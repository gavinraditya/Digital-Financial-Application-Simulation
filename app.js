(() => {
  'use strict';

  const STORAGE_KEY = 'fingoApplicationsV2';
  const DRAFT_KEY = 'fingoDraftV2';
  const FLAT_RATE = 0.095;

  const MONEY_FIELDS = new Set([
    'monthlyIncome',
    'otrPrice',
    'downPayment'
  ]);

  const ACTIVE_DUPLICATE_STATUSES = new Set([
    'SUBMITTED',
    'DOCUMENT_REVIEW',
    'CREDIT_REVIEW',
    'APPROVED'
  ]);

  const ALLOWED_TENORS = new Set([
    12,
    24,
    36,
    48,
    60
  ]);

  let currentStep = 1;
  let lastSubmitted = null;

  const $ = (
    selector,
    root = document
  ) => root.querySelector(selector);

  const $$ = (
    selector,
    root = document
  ) => [
    ...root.querySelectorAll(selector)
  ];

  const form =
    $('#applicationForm');

  const steps =
    $$('.step');

  const panels =
    $$('.form-step');

  const toast =
    $('#toast');

  if (!form) {
    console.error(
      'Form #applicationForm tidak ditemukan.'
    );

    return;
  }

  const rupiah = (value) =>
    new Intl.NumberFormat(
      'id-ID',
      {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0
      }
    ).format(
      Number(value || 0)
    );

  const dateTime = (iso) => {
    const date =
      new Date(iso);

    if (
      Number.isNaN(
        date.getTime()
      )
    ) {
      return '-';
    }

    return new Intl.DateTimeFormat(
      'id-ID',
      {
        dateStyle: 'medium',
        timeStyle: 'short'
      }
    ).format(date);
  };

  const normalizeText = (value) =>
    String(value ?? '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');

  /**
   * Mengubah nilai tampilan:
   * 5.300.000 menjadi 5300000.
   */
  const parseMoney = (value) => {
    const digits =
      String(value ?? '')
        .replace(/[^\d]/g, '');

    return digits
      ? Number(digits)
      : 0;
  };

  /**
   * Mengubah input:
   * 5300000 menjadi 5.300.000.
   */
  const formatMoneyInput = (
    value
  ) => {
    const digits =
      String(value ?? '')
        .replace(/[^\d]/g, '')
        .replace(/^0+(?=\d)/, '');

    if (!digits) {
      return '';
    }

    return digits.replace(
      /\B(?=(\d{3})+(?!\d))/g,
      '.'
    );
  };

  /**
   * Membaca JSON dengan aman.
   */
  const safeJsonParse = (
    text,
    fallback
  ) => {
    if (
      text === null ||
      text === undefined ||
      text === ''
    ) {
      return fallback;
    }

    try {
      const parsed =
        JSON.parse(text);

      return parsed ?? fallback;
    } catch (error) {
      console.error(
        'JSON tidak dapat dibaca:',
        error
      );

      return fallback;
    }
  };

  /**
   * Mengambil daftar aplikasi.
   * Hasil selalu berupa array.
   */
  const getApplications = () => {
    const data =
      safeJsonParse(
        localStorage.getItem(
          STORAGE_KEY
        ),
        []
      );

    return Array.isArray(data)
      ? data
      : [];
  };

  const setApplications = (
    items
  ) => {
    if (!Array.isArray(items)) {
      throw new TypeError(
        'Data pengajuan harus berupa array.'
      );
    }

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(items)
    );
  };

  const showToast = (
    message
  ) => {
    if (!toast) {
      console.log(message);
      return;
    }

    toast.textContent =
      message;

    toast.classList.add(
      'show'
    );

    window.setTimeout(
      () => {
        toast.classList.remove(
          'show'
        );
      },
      3200
    );
  };

  /**
   * Menghindari HTML injection pada
   * data yang ditampilkan ke innerHTML.
   */
  const escapeHtml = (value) =>
    String(value).replace(
      /[&<>'"]/g,
      (character) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          "'": '&#039;',
          '"': '&quot;'
        })[character]
    );

  /**
   * Membuat UUID dengan Web Crypto API.
   */
  const createUuid = () => {
    if (
      globalThis.crypto
        ?.randomUUID
    ) {
      return globalThis.crypto
        .randomUUID();
    }

    if (
      globalThis.crypto
        ?.getRandomValues
    ) {
      const bytes =
        new Uint8Array(16);

      globalThis.crypto
        .getRandomValues(bytes);

      bytes[6] =
        (bytes[6] & 0x0f) |
        0x40;

      bytes[8] =
        (bytes[8] & 0x3f) |
        0x80;

      const hex = [
        ...bytes
      ]
        .map(
          (byte) =>
            byte
              .toString(16)
              .padStart(2, '0')
        )
        .join('');

      return (
        `${hex.slice(0, 8)}-` +
        `${hex.slice(8, 12)}-` +
        `${hex.slice(12, 16)}-` +
        `${hex.slice(16, 20)}-` +
        `${hex.slice(20)}`
      );
    }

    return (
      `${Date.now().toString(36)}-` +
      `${Math.random()
        .toString(36)
        .slice(2)}-` +
      `${Math.random()
        .toString(36)
        .slice(2)}`
    );
  };

  /**
   * Nomor pengajuan menggunakan bagian
   * dari UUID, bukan angka acak 4 digit.
   */
  const generateApplicationNo = (
    existingApplications = []
  ) => {
    const now =
      new Date();

    const datePart = [
      now.getFullYear(),

      String(
        now.getMonth() + 1
      ).padStart(2, '0'),

      String(
        now.getDate()
      ).padStart(2, '0')
    ].join('');

    const usedNumbers =
      new Set(
        existingApplications.map(
          (item) =>
            item.applicationNo
        )
      );

    for (
      let attempt = 0;
      attempt < 10;
      attempt += 1
    ) {
      const uniquePart =
        createUuid()
          .replace(/-/g, '')
          .slice(0, 10)
          .toUpperCase();

      const applicationNo =
        `DFA-${datePart}-${uniquePart}`;

      if (
        !usedNumbers.has(
          applicationNo
        )
      ) {
        return applicationNo;
      }
    }

    throw new Error(
      'Nomor pengajuan unik tidak dapat dibuat. Silakan ulangi.'
    );
  };

  /**
   * Mengubah input nominal menjadi text
   * agar bisa menampilkan titik ribuan.
   */
  const initializeMoneyFields =
    () => {
      MONEY_FIELDS.forEach(
        (fieldName) => {
          const field =
            form.elements[
              fieldName
            ];

          if (!field) {
            return;
          }

          field.type = 'text';
          field.inputMode =
            'numeric';

          field.autocomplete =
            'off';

          field.dataset.money =
            'true';

          if (field.value) {
            field.value =
              formatMoneyInput(
                field.value
              );
          }
        }
      );
    };

  /**
   * Mengambil data form.
   * Field uang dikonversi menjadi number.
   */
  const formDataObject = () => {
    const data =
      Object.fromEntries(
        new FormData(
          form
        ).entries()
      );

    MONEY_FIELDS.forEach(
      (fieldName) => {
        data[fieldName] =
          parseMoney(
            data[fieldName]
          );
      }
    );

    return data;
  };

  /**
   * Menghitung simulasi pembiayaan
   * dengan bunga flat.
   */
  const calculate = (
    data = formDataObject()
  ) => {
    const otr =
      Number(
        data.otrPrice || 0
      );

    const dp =
      Number(
        data.downPayment || 0
      );

    const tenor =
      Number(
        data.tenorMonths || 0
      );

    const principal =
      Math.max(
        0,
        otr - dp
      );

    const totalInterest =
      principal *
      FLAT_RATE *
      (tenor / 12);

    const installment =
      tenor > 0
        ? (
            principal +
            totalInterest
          ) / tenor
        : 0;

    return {
      otr,
      dp,
      tenor,
      principal,
      totalInterest,
      installment
    };
  };

  const updateSimulation = () => {
    const simulation =
      calculate();

    $('#simOtr').textContent =
      rupiah(
        simulation.otr
      );

    $('#simDp').textContent =
      rupiah(
        simulation.dp
      );

    $('#simPrincipal')
      .textContent =
      rupiah(
        simulation.principal
      );

    $('#simInstallment')
      .textContent =
      rupiah(
        Math.ceil(
          simulation.installment /
            1000
        ) * 1000
      );
  };

  const ageFromDate = (
    dateString
  ) => {
    if (!dateString) {
      return 0;
    }

    const birthDate =
      new Date(
        `${dateString}T00:00:00`
      );

    if (
      Number.isNaN(
        birthDate.getTime()
      )
    ) {
      return 0;
    }

    const now =
      new Date();

    let age =
      now.getFullYear() -
      birthDate.getFullYear();

    const monthDifference =
      now.getMonth() -
      birthDate.getMonth();

    if (
      monthDifference < 0 ||
      (
        monthDifference === 0 &&
        now.getDate() <
          birthDate.getDate()
      )
    ) {
      age -= 1;
    }

    return age;
  };

  const fieldError = (
    field,
    message
  ) => {
    field.classList.toggle(
      'invalid',
      Boolean(message)
    );

    const errorHolder =
      field
        .closest('label')
        ?.querySelector(
          '.error'
        );

    if (errorHolder) {
      errorHolder.textContent =
        message || '';
    }

    return !message;
  };

  const validateField = (
    field
  ) => {
    if (!field?.name) {
      return true;
    }

    const rawValue =
      String(
        field.value ?? ''
      ).trim();

    const name =
      field.name;

    let message = '';

    if (
      field.required &&
      !rawValue
    ) {
      message =
        'Kolom ini wajib diisi.';
    }

    if (
      !message &&
      name === 'fullName' &&
      rawValue.length < 3
    ) {
      message =
        'Nama minimal 3 karakter.';
    }

    if (
      !message &&
      name === 'nik' &&
      !/^\d{16}$/.test(
        rawValue
      )
    ) {
      message =
        'NIK harus terdiri dari 16 digit.';
    }

    if (
      !message &&
      name === 'birthDate' &&
      ageFromDate(
        rawValue
      ) < 21
    ) {
      message =
        'Usia pemohon minimal 21 tahun.';
    }

    if (
      !message &&
      name === 'phone' &&
      !/^0?8\d{8,13}$/.test(
        rawValue.replace(
          /[\s-]/g,
          ''
        )
      )
    ) {
      message =
        'Masukkan nomor handphone Indonesia yang valid.';
    }

    if (
      !message &&
      name === 'email' &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
        rawValue
      )
    ) {
      message =
        'Format email tidak valid.';
    }

    if (
      !message &&
      name ===
        'monthlyIncome' &&
      parseMoney(
        rawValue
      ) < 1000000
    ) {
      message =
        'Penghasilan minimal Rp1.000.000 untuk simulasi.';
    }

    if (
      !message &&
      name ===
        'manufactureYear'
    ) {
      const year =
        Number(rawValue);

      const currentYear =
        new Date()
          .getFullYear();

      if (
        year <
          currentYear - 10 ||
        year >
          currentYear + 1
      ) {
        message =
          `Tahun kendaraan harus antara ` +
          `${currentYear - 10} dan ` +
          `${currentYear + 1}.`;
      }
    }

    if (
      !message &&
      name === 'otrPrice' &&
      parseMoney(
        rawValue
      ) < 5000000
    ) {
      message =
        'Harga OTR minimal Rp5.000.000.';
    }

    if (
      !message &&
      name ===
        'downPayment'
    ) {
      const otr =
        parseMoney(
          form.elements
            .otrPrice
            ?.value
        );

      const dp =
        parseMoney(
          rawValue
        );

      if (
        otr > 0 &&
        dp < otr * 0.2
      ) {
        message =
          'DP minimal 20% dari harga OTR.';
      } else if (
        otr > 0 &&
        dp >= otr
      ) {
        message =
          'DP harus lebih kecil dari harga OTR.';
      }
    }

    if (
      !message &&
      name ===
        'tenorMonths' &&
      !ALLOWED_TENORS.has(
        Number(rawValue)
      )
    ) {
      message =
        'Pilih tenor yang tersedia.';
    }

    return fieldError(
      field,
      message
    );
  };

  const validateStep = (
    stepNumber
  ) => {
    const panel = $(
      `.form-step[data-panel="${stepNumber}"]`
    );

    if (!panel) {
      console.error(
        `Panel langkah ${stepNumber} tidak ditemukan.`
      );

      return false;
    }

    const fields = $$(
      'input, select',
      panel
    ).filter(
      (field) =>
        field.name !==
        'consent'
    );

    return fields
      .map(validateField)
      .every(Boolean);
  };

  const validateConsent =
    () => {
      const consent =
        form.elements
          .consent;

      const valid =
        Boolean(
          consent?.checked
        );

      const errorElement =
        $('.consent-error');

      if (errorElement) {
        errorElement.textContent =
          valid
            ? ''
            : 'Persetujuan wajib dicentang sebelum pengajuan dikirim.';
      }

      return valid;
    };

  const updateReview = () => {
    const data =
      formDataObject();

    const simulation =
      calculate(data);

    const maskedNik =
      data.nik
        ? `${data.nik.slice(0, 6)}••••••${data.nik.slice(-4)}`
        : '-';

    const items = [
      [
        'Nama',
        data.fullName
      ],
      [
        'NIK',
        maskedNik
      ],
      [
        'Kontak',
        `${data.phone || '-'} / ` +
        `${data.email || '-'}`
      ],
      [
        'Pekerjaan',
        `${data.employmentType || '-'} • ` +
        `${rupiah(data.monthlyIncome)}`
      ],
      [
        'Kendaraan',
        `${data.vehicleCondition || '-'} ` +
        `${data.vehicleType || '-'} • ` +
        `${data.brand || '-'} ` +
        `${data.model || '-'}`
      ],
      [
        'Tahun / Dealer',
        `${data.manufactureYear || '-'} • ` +
        `${data.dealerName || '-'}`
      ],
      [
        'Harga OTR',
        rupiah(
          simulation.otr
        )
      ],
      [
        'DP',
        rupiah(
          simulation.dp
        )
      ],
      [
        'Tenor',
        `${simulation.tenor || 0} bulan`
      ],
      [
        'Estimasi angsuran',
        rupiah(
          Math.ceil(
            simulation.installment /
              1000
          ) * 1000
        )
      ]
    ];

    $('#reviewSummary')
      .innerHTML =
      items
        .map(
          ([label, value]) => `
            <div class="review-item">
              <span>
                ${escapeHtml(label)}
              </span>
              <strong>
                ${escapeHtml(value || '-')}
              </strong>
            </div>
          `
        )
        .join('');
  };

  const showStep = (
    stepNumber
  ) => {
    currentStep =
      Math.max(
        1,
        Math.min(
          4,
          Number(
            stepNumber
          ) || 1
        )
      );

    panels.forEach(
      (panel) => {
        panel.classList.toggle(
          'active',
          Number(
            panel.dataset.panel
          ) === currentStep
        );
      }
    );

    steps.forEach(
      (step) => {
        const number =
          Number(
            step.dataset.step
          );

        step.classList.toggle(
          'active',
          number === currentStep
        );

        step.classList.toggle(
          'done',
          number < currentStep
        );
      }
    );

    $('#prevBtn').hidden =
      currentStep === 1;

    $('#nextBtn').hidden =
      currentStep === 4;

    $('#submitBtn').hidden =
      currentStep !== 4;

    if (
      currentStep === 4
    ) {
      updateReview();
    }

    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    });
  };

  const statusLabel = (
    status
  ) =>
    ({
      DRAFT:
        'Draft',

      SUBMITTED:
        'Pengajuan Diterima',

      DOCUMENT_REVIEW:
        'Pemeriksaan Dokumen',

      CREDIT_REVIEW:
        'Analisis Kredit',

      APPROVED:
        'Disetujui',

      REJECTED:
        'Ditolak',

      CANCELLED:
        'Dibatalkan'
    })[status] || status;

  const statusNext = {
    SUBMITTED:
      'DOCUMENT_REVIEW',

    DOCUMENT_REVIEW:
      'CREDIT_REVIEW',

    CREDIT_REVIEW:
      'APPROVED'
  };

  /**
   * Membuat notifikasi simulasi
   * pada setiap perubahan status.
   */
  const createNotification = (
    application,
    status,
    message = ''
  ) => {
    const statusMessages = {
      SUBMITTED:
        'Pengajuan Anda telah diterima dan menunggu pemeriksaan dokumen.',

      DOCUMENT_REVIEW:
        'Dokumen pengajuan Anda sedang diperiksa.',

      CREDIT_REVIEW:
        'Pengajuan Anda sedang dalam tahap analisis kredit.',

      APPROVED:
        'Selamat, pengajuan pembiayaan Anda disetujui.',

      REJECTED:
        'Pengajuan pembiayaan Anda belum dapat disetujui.',

      CANCELLED:
        'Pengajuan pembiayaan Anda telah dibatalkan.'
    };

    return {
      notificationId:
        createUuid(),

      applicationNo:
        application.applicationNo,

      channel:
        'IN_APP',

      status,

      message:
        message ||
        statusMessages[status] ||
        `Status berubah menjadi ${statusLabel(status)}.`,

      deliveryStatus:
        'SIMULATED_DELIVERED',

      createdAt:
        new Date()
          .toISOString()
    };
  };

  /**
   * Membentuk objek pengajuan.
   */
  const buildApplication = (
    existingApplications,
    status = 'SUBMITTED'
  ) => {
    const data =
      formDataObject();

    const simulation =
      calculate(data);

    const now =
      new Date()
        .toISOString();

    const application = {
      applicationId:
        createUuid(),

      applicationNo:
        generateApplicationNo(
          existingApplications
        ),

      status,

      publicStatus:
        statusLabel(status),

      createdAt:
        now,

      submittedAt:
        now,

      updatedAt:
        now,

      customer: {
        fullName:
          String(
            data.fullName || ''
          ).trim(),

        nik:
          String(
            data.nik || ''
          ),

        birthDate:
          data.birthDate,

        phone:
          data.phone,

        email:
          data.email,

        employmentType:
          data.employmentType,

        monthlyIncome:
          Number(
            data.monthlyIncome
          ),

        domicile:
          data.domicile
      },

      vehicle: {
        vehicleType:
          data.vehicleType,

        condition:
          data.vehicleCondition,

        brand:
          String(
            data.brand || ''
          ).trim(),

        model:
          String(
            data.model || ''
          ).trim(),

        manufactureYear:
          Number(
            data.manufactureYear
          ),

        dealerName:
          String(
            data.dealerName || ''
          ).trim(),

        otrPrice:
          simulation.otr
      },

      financing: {
        downPayment:
          simulation.dp,

        tenorMonths:
          simulation.tenor,

        principal:
          simulation.principal,

        annualFlatRate:
          FLAT_RATE,

        totalInterest:
          Math.round(
            simulation.totalInterest
          ),

        indicativeMonthlyInstallment:
          Math.ceil(
            simulation.installment /
              1000
          ) * 1000,

        calculationVersion:
          'PROTOTYPE-FLAT-9.5-V1'
      },

      consent: {
        accepted:
          true,

        version:
          'PROTOTYPE-CONSENT-V1',

        acceptedAt:
          now
      },

      statusHistory: [
        {
          status,

          publicStatus:
            statusLabel(status),

          at:
            now,

          actor:
            'CUSTOMER',

          note:
            'Pengajuan berhasil disimpan pada simulasi.'
        }
      ],

      notifications:
        [],

      prototypeMetadata: {
        persistence:
          'LOCAL_STORAGE',

        securityScope:
          'DEMONSTRATION_ONLY'
      }
    };

    application
      .notifications
      .push(
        createNotification(
          application,
          status
        )
      );

    return application;
  };

  /**
   * Deteksi duplikat berdasarkan:
   * - NIK
   * - jenis kendaraan
   * - merek
   * - model
   * - tahun
   * - status masih aktif
   */
  const findDuplicateApplication = (
    applications,
    candidate
  ) =>
    applications.find(
      (existing) => {
        if (
          !ACTIVE_DUPLICATE_STATUSES
            .has(
              existing.status
            )
        ) {
          return false;
        }

        const sameNik =
          String(
            existing.customer
              ?.nik || ''
          ) ===
          String(
            candidate.customer
              .nik || ''
          );

        const sameVehicleType =
          normalizeText(
            existing.vehicle
              ?.vehicleType
          ) ===
          normalizeText(
            candidate.vehicle
              .vehicleType
          );

        const sameBrand =
          normalizeText(
            existing.vehicle
              ?.brand
          ) ===
          normalizeText(
            candidate.vehicle
              .brand
          );

        const sameModel =
          normalizeText(
            existing.vehicle
              ?.model
          ) ===
          normalizeText(
            candidate.vehicle
              .model
          );

        const sameYear =
          Number(
            existing.vehicle
              ?.manufactureYear
          ) ===
          Number(
            candidate.vehicle
              .manufactureYear
          );

        return (
          sameNik &&
          sameVehicleType &&
          sameBrand &&
          sameModel &&
          sameYear
        );
      }
    );

  const saveDraft = () => {
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          data:
            formDataObject(),

          step:
            currentStep,

          savedAt:
            new Date()
              .toISOString()
        })
      );

      showToast(
        'Draft berhasil disimpan pada browser.'
      );
    } catch (error) {
      console.error(
        'Draft gagal disimpan:',
        error
      );

      showToast(
        'Draft tidak dapat disimpan.'
      );
    }
  };

  const restoreDraft = () => {
    const draft =
      safeJsonParse(
        localStorage.getItem(
          DRAFT_KEY
        ),
        null
      );

    if (
      !draft?.data ||
      typeof draft.data !==
        'object'
    ) {
      return;
    }

    Object.entries(
      draft.data
    ).forEach(
      ([name, value]) => {
        const field =
          form.elements[name];

        if (!field) {
          return;
        }

        if (
          field.type ===
          'checkbox'
        ) {
          field.checked =
            value === 'on' ||
            value === true;
        } else if (
          MONEY_FIELDS.has(name)
        ) {
          field.value =
            formatMoneyInput(
              value
            );
        } else {
          field.value =
            value;
        }
      }
    );

    updateSimulation();

    showStep(
      Number(
        draft.step || 1
      )
    );

    showToast(
      'Draft terakhir dipulihkan.'
    );
  };

  const downloadJson = (
    data,
    filename
  ) => {
    const blob =
      new Blob(
        [
          JSON.stringify(
            data,
            null,
            2
          )
        ],
        {
          type:
            'application/json'
        }
      );

    const url =
      URL.createObjectURL(
        blob
      );

    const link =
      document.createElement(
        'a'
      );

    link.href = url;
    link.download = filename;

    document.body
      .appendChild(link);

    link.click();
    link.remove();

    window.setTimeout(
      () => {
        URL.revokeObjectURL(
          url
        );
      },
      500
    );
  };

  const renderTracking = (
    application
  ) => {
    const result =
      $('#trackingResult');

    if (!application) {
      result.className =
        'result-card empty';

      result.innerHTML = `
        <div class="empty-icon">
          !
        </div>

        <h3>
          Pengajuan tidak ditemukan
        </h3>

        <p>
          Periksa kembali nomor pengajuan
          dan 4 digit terakhir NIK.
        </p>
      `;

      return;
    }

    const history =
      Array.isArray(
        application.statusHistory
      )
        ? application.statusHistory
        : [];

    const notifications =
      Array.isArray(
        application.notifications
      )
        ? application.notifications
        : [];

    const latestNotification =
      notifications.length
        ? notifications[
            notifications.length - 1
          ]
        : null;

    result.className =
      'result-card';

    result.innerHTML = `
      <div class="status-panel">
        <div>
          <p class="eyebrow">
            ${escapeHtml(
              application.applicationNo
            )}
          </p>

          <h3>
            ${escapeHtml(
              application.customer.fullName
            )}
          </h3>

          <p class="muted">
            ${escapeHtml(
              application.vehicle.brand
            )}

            ${escapeHtml(
              application.vehicle.model
            )}

            •

            ${rupiah(
              application.financing.principal
            )}
          </p>
        </div>

        <span class="status-chip">
          ${escapeHtml(
            statusLabel(
              application.status
            )
          )}
        </span>
      </div>

      <div class="timeline">
        ${
          history
            .slice()
            .reverse()
            .map(
              (item) => `
                <div class="timeline-item">
                  <div class="timeline-dot">
                  </div>

                  <div>
                    <strong>
                      ${escapeHtml(
                        statusLabel(
                          item.status
                        )
                      )}
                    </strong>

                    <p>
                      ${escapeHtml(
                        item.note ||
                        item.publicStatus ||
                        ''
                      )}
                    </p>

                    <small>
                      ${dateTime(
                        item.at
                      )}
                    </small>
                  </div>
                </div>
              `
            )
            .join('')
        }
      </div>

      ${
        latestNotification
          ? `
            <div
              class="notice"
              style="margin-top:18px"
            >
              <strong>
                Notifikasi simulasi terbaru:
              </strong>

              <p
                style="margin:8px 0 0"
              >
                ${escapeHtml(
                  latestNotification
                    .message
                )}
              </p>

              <small>
                ${dateTime(
                  latestNotification
                    .createdAt
                )}
                • Kanal IN_APP
              </small>
            </div>
          `
          : ''
      }
    `;
  };

  const renderAdmin = () => {
    const applications =
      getApplications();

    const counts = {
      total:
        applications.length,

      submitted:
        0,

      review:
        0,

      approved:
        0
    };

    applications.forEach(
      (application) => {
        if (
          application.status ===
          'SUBMITTED'
        ) {
          counts.submitted += 1;
        }

        if (
          [
            'DOCUMENT_REVIEW',
            'CREDIT_REVIEW'
          ].includes(
            application.status
          )
        ) {
          counts.review += 1;
        }

        if (
          application.status ===
          'APPROVED'
        ) {
          counts.approved += 1;
        }
      }
    );

    $('#adminStats')
      .innerHTML =
      [
        [
          'Total',
          counts.total
        ],
        [
          'Baru',
          counts.submitted
        ],
        [
          'Dalam Review',
          counts.review
        ],
        [
          'Disetujui',
          counts.approved
        ]
      ]
        .map(
          ([label, value]) => `
            <div class="stat-card">
              <span>
                ${label}
              </span>

              <strong>
                ${value}
              </strong>
            </div>
          `
        )
        .join('');

    const body =
      $('#adminTableBody');

    if (
      !applications.length
    ) {
      body.innerHTML = `
        <tr>
          <td
            colspan="7"
            class="empty-row"
          >
            Belum ada data pengajuan.
            Silakan kirim pengajuan
            dari menu Pengajuan.
          </td>
        </tr>
      `;

      return;
    }

    body.innerHTML =
      applications
        .slice()
        .reverse()
        .map(
          (application) => `
            <tr>
              <td>
                <strong>
                  ${escapeHtml(
                    application.applicationNo
                  )}
                </strong>

                <br>

                <small>
                  ${dateTime(
                    application.createdAt
                  )}
                </small>
              </td>

              <td>
                ${escapeHtml(
                  application.customer.fullName
                )}

                <br>

                <small>
                  NIK ••••
                  ${escapeHtml(
                    application.customer.nik.slice(
                      -4
                    )
                  )}
                </small>
              </td>

              <td>
                ${escapeHtml(
                  application.vehicle.brand
                )}

                ${escapeHtml(
                  application.vehicle.model
                )}

                <br>

                <small>
                  ${application.vehicle.manufactureYear}
                  •

                  ${escapeHtml(
                    application.vehicle.condition
                  )}
                </small>
              </td>

              <td>
                ${rupiah(
                  application.financing.principal
                )}

                <br>

                <small>
                  ${application.financing.tenorMonths}
                  bulan
                </small>
              </td>

              <td>
                <span class="status-chip">
                  ${escapeHtml(
                    statusLabel(
                      application.status
                    )
                  )}
                </span>
              </td>

              <td>
                ${dateTime(
                  application.updatedAt
                )}
              </td>

              <td>
                <div class="table-actions">
                  ${
                    statusNext[
                      application.status
                    ]
                      ? `
                        <button
                          class="mini-btn"
                          data-action="next"
                          data-no="${application.applicationNo}"
                        >
                          Lanjut Status
                        </button>
                      `
                      : ''
                  }

                  ${
                    application.status ===
                    'CREDIT_REVIEW'
                      ? `
                        <button
                          class="mini-btn"
                          data-action="reject"
                          data-no="${application.applicationNo}"
                        >
                          Tolak
                        </button>
                      `
                      : ''
                  }

                  <button
                    class="mini-btn"
                    data-action="json"
                    data-no="${application.applicationNo}"
                  >
                    JSON
                  </button>
                </div>
              </td>
            </tr>
          `
        )
        .join('');
  };

  const changeStatus = (
    applicationNo,
    newStatus
  ) => {
    const applications =
      getApplications();

    const application =
      applications.find(
        (item) =>
          item.applicationNo ===
          applicationNo
      );

    if (
      !application ||
      !newStatus
    ) {
      return;
    }

    const now =
      new Date()
        .toISOString();

    application.status =
      newStatus;

    application.publicStatus =
      statusLabel(newStatus);

    application.updatedAt =
      now;

    if (
      !Array.isArray(
        application.statusHistory
      )
    ) {
      application.statusHistory =
        [];
    }

    if (
      !Array.isArray(
        application.notifications
      )
    ) {
      application.notifications =
        [];
    }

    application
      .statusHistory
      .push({
        status:
          newStatus,

        publicStatus:
          statusLabel(newStatus),

        at:
          now,

        actor:
          'OPERATIONS_DEMO',

        note:
          `Status diubah melalui ` +
          `Manajemen Pengajuan ` +
          `menjadi ` +
          `${statusLabel(newStatus)}.`
      });

    application
      .notifications
      .push(
        createNotification(
          application,
          newStatus
        )
      );

    setApplications(
      applications
    );

    renderAdmin();

    showToast(
      `Status ${applicationNo} ` +
      `diperbarui menjadi ` +
      `${statusLabel(newStatus)}.`
    );
  };

  /**
   * Navigasi utama.
   */
  $$('.nav-link').forEach(
    (button) => {
      button.addEventListener(
        'click',
        () => {
          $$('.nav-link').forEach(
            (
              navigationButton
            ) => {
              navigationButton
                .classList
                .toggle(
                  'active',
                  navigationButton ===
                    button
                );
            }
          );

          $$('.view').forEach(
            (view) => {
              view.classList.remove(
                'active'
              );
            }
          );

          $(
            `#${button.dataset.view}View`
          )?.classList.add(
            'active'
          );

          if (
            button.dataset.view ===
            'admin'
          ) {
            renderAdmin();
          }

          window.scrollTo({
            top: 0,
            behavior: 'smooth'
          });
        }
      );
    }
  );

  /**
   * Format nominal otomatis.
   */
  form.addEventListener(
    'input',
    (event) => {
      const field =
        event.target;

      if (
        !field.matches(
          'input, select'
        )
      ) {
        return;
      }

      if (
        MONEY_FIELDS.has(
          field.name
        )
      ) {
        field.value =
          formatMoneyInput(
            field.value
          );
      }

      validateField(field);
      updateSimulation();
    }
  );

  $('#nextBtn')
    .addEventListener(
      'click',
      () => {
        if (
          validateStep(
            currentStep
          )
        ) {
          showStep(
            currentStep + 1
          );
        } else {
          showToast(
            'Periksa kembali data yang belum valid.'
          );
        }
      }
    );

  $('#prevBtn')
    .addEventListener(
      'click',
      () => {
        showStep(
          currentStep - 1
        );
      }
    );

  $('#saveDraftBtn')
    .addEventListener(
      'click',
      saveDraft
    );

  steps.forEach(
    (step) => {
      step.addEventListener(
        'click',
        () => {
          const target =
            Number(
              step.dataset.step
            );

          if (
            target <= currentStep ||
            validateStep(
              currentStep
            )
          ) {
            showStep(target);
          }
        }
      );
    }
  );

  /**
   * Submit pengajuan.
   */
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault();

      if (
        form.dataset
          .submitting === 'true'
      ) {
        return;
      }

      const allValid =
        [
          1,
          2,
          3
        ]
          .map(validateStep)
          .every(Boolean) &&
        validateConsent();

      if (!allValid) {
        showToast(
          'Pengajuan belum dapat dikirim. Periksa data dan persetujuan.'
        );

        return;
      }

      const submitButton =
        $('#submitBtn');

      form.dataset.submitting =
        'true';

      submitButton.disabled =
        true;

      const originalLabel =
        submitButton.textContent;

      submitButton.textContent =
        'Menyimpan...';

      try {
        const applications =
          getApplications();

        const application =
          buildApplication(
            applications
          );

        const duplicate =
          findDuplicateApplication(
            applications,
            application
          );

        if (duplicate) {
          showToast(
            `Pengajuan serupa masih aktif dengan nomor ` +
            `${duplicate.applicationNo}.`
          );

          return;
        }

        applications.push(
          application
        );

        setApplications(
          applications
        );

        localStorage.removeItem(
          DRAFT_KEY
        );

        lastSubmitted =
          application;

        $('#successApplicationNo')
          .textContent =
          application.applicationNo;

        $('#successModal').hidden =
          false;

        renderAdmin();
      } catch (error) {
        console.error(
          'Pengajuan gagal disimpan:',
          error
        );

        showToast(
          'Terjadi kesalahan saat menyimpan pengajuan.'
        );
      } finally {
        form.dataset.submitting =
          'false';

        submitButton.disabled =
          false;

        submitButton.textContent =
          originalLabel;
      }
    }
  );

  $('#closeModalBtn')
    .addEventListener(
      'click',
      () => {
        $('#successModal').hidden =
          true;

        form.reset();
        currentStep = 1;

        updateSimulation();
        showStep(1);
      }
    );

  $('#downloadJsonBtn')
    .addEventListener(
      'click',
      () => {
        if (
          lastSubmitted
        ) {
          downloadJson(
            lastSubmitted,
            `${lastSubmitted.applicationNo}.json`
          );
        }
      }
    );

  $('#successModal')
    .addEventListener(
      'click',
      (event) => {
        if (
          event.target.id ===
          'successModal'
        ) {
          $('#successModal').hidden =
            true;
        }
      }
    );

  /**
   * Pelacakan pengajuan.
   */
  $('#trackingForm')
    .addEventListener(
      'submit',
      (event) => {
        event.preventDefault();

        const trackingForm =
          event.currentTarget;

        const applicationNo =
          trackingForm
            .elements
            .applicationNo
            .value
            .trim()
            .toUpperCase();

        const lastFourDigits =
          trackingForm
            .elements
            .nikLast4
            .value
            .trim();

        fieldError(
          trackingForm
            .elements
            .applicationNo,

          applicationNo
            ? ''
            : 'Nomor pengajuan wajib diisi.'
        );

        fieldError(
          trackingForm
            .elements
            .nikLast4,

          /^\d{4}$/.test(
            lastFourDigits
          )
            ? ''
            : 'Masukkan tepat 4 digit.'
        );

        if (
          !applicationNo ||
          !/^\d{4}$/.test(
            lastFourDigits
          )
        ) {
          return;
        }

        const application =
          getApplications()
            .find(
              (item) =>
                item.applicationNo ===
                  applicationNo &&
                String(
                  item.customer
                    ?.nik || ''
                ).endsWith(
                  lastFourDigits
                )
            );

        renderTracking(
          application
        );
      }
    );

  /**
   * Tombol aksi Manajemen Pengajuan.
   */
  $('#adminTableBody')
    .addEventListener(
      'click',
      (event) => {
        const button =
          event.target.closest(
            'button[data-action]'
          );

        if (!button) {
          return;
        }

        const application =
          getApplications()
            .find(
              (item) =>
                item.applicationNo ===
                button.dataset.no
            );

        if (!application) {
          return;
        }

        if (
          button.dataset
            .action === 'next'
        ) {
          changeStatus(
            application.applicationNo,
            statusNext[
              application.status
            ]
          );
        }

        if (
          button.dataset
            .action === 'reject'
        ) {
          changeStatus(
            application.applicationNo,
            'REJECTED'
          );
        }

        if (
          button.dataset
            .action === 'json'
        ) {
          downloadJson(
            application,
            `${application.applicationNo}.json`
          );
        }
      }
    );

  $('#exportBtn')
    .addEventListener(
      'click',
      () => {
        downloadJson(
          getApplications(),
          'digital-financing-applications.json'
        );
      }
    );

  $('#resetBtn')
    .addEventListener(
      'click',
      () => {
        if (
          !confirm(
            'Hapus seluruh data pengajuan demo pada browser ini?'
          )
        ) {
          return;
        }

        localStorage.removeItem(
          STORAGE_KEY
        );

        localStorage.removeItem(
          DRAFT_KEY
        );

        renderAdmin();

        showToast(
          'Data demo berhasil dihapus.'
        );
      }
    );

  
  initializeMoneyFields();
  updateSimulation();
  restoreDraft();
  renderAdmin();
})();