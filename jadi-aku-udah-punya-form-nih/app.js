(function () {
  const { PDFDocument } = window.PDFLib || {};
  const form = document.getElementById("commission-form");
  const resultLog = document.getElementById("resultLog");
  const statusPill = document.getElementById("status-pill");
  const downloadPdfOnlyButton = document.getElementById("downloadPdfOnly");
  const templateInput = document.getElementById("pdfTemplate");
  const agentMasterInput = document.getElementById("agentMasterFile");
  const agentList = document.getElementById("agentList");
  const submissionIdInput = document.getElementById("submissionId");
  const submissionDateInput = document.getElementById("submissionDate");
  const emailToInput = document.getElementById("emailTo");
  const emailCcInput = document.getElementById("emailCc");
  const agentNameInput = document.getElementById("agentName");
  const bankNameInput = document.getElementById("bankName");
  const accountNameInput = document.getElementById("accountName");
  const accountNumberInput = document.getElementById("accountNumber");
  const commissionRateInput = document.getElementById("commissionRate");

  const config = window.APP_CONFIG || {};
  const defaultRecipients = config.defaultRecipients || { to: "", cc: [] };
  let agentMaster = [];

  initialize();

  function initialize() {
    submissionIdInput.value = buildSubmissionId();
    submissionDateInput.value = new Date().toISOString().slice(0, 10);
    emailToInput.value = defaultRecipients.to || "";
    emailCcInput.value = (defaultRecipients.cc || []).join(", ");

    form.addEventListener("submit", handleSubmit);
    downloadPdfOnlyButton.addEventListener("click", handlePdfOnlyDownload);
    agentMasterInput.addEventListener("change", handleAgentMasterUpload);
    agentNameInput.addEventListener("input", handleAgentSelection);

    loadAgentMasterFromApi();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setStatus("Processing", "busy");
    writeLog("Memulai proses submission...");

    try {
      const payload = collectFormData();
      let pdfAttachment = null;

      if (payload.options.generatePdf) {
        pdfAttachment = await generatePdfAttachment(payload.formData);
        triggerDownload(pdfAttachment.bytes, pdfAttachment.filename);
        writeLog("PDF berhasil dibuat.");
      }

      if (payload.options.createGmailDraft || payload.options.logToSheets) {
        await submitToAppsScript(payload, pdfAttachment);
      }

      if (!payload.options.createGmailDraft && !payload.options.logToSheets) {
        writeLog("Tidak ada request ke backend. Hanya proses lokal yang dijalankan.");
      }

      submissionIdInput.value = buildSubmissionId();
      setStatus("Success", "success");
      writeLog("Submission selesai.");
    } catch (error) {
      console.error(error);
      setStatus("Failed", "error");
      writeLog(`Error: ${error.message}`);
    }
  }

  async function handlePdfOnlyDownload() {
    setStatus("Generating", "busy");

    try {
      const { formData } = collectFormData();
      const pdfAttachment = await generatePdfAttachment(formData);
      triggerDownload(pdfAttachment.bytes, pdfAttachment.filename);
      setStatus("Success", "success");
      writeLog("PDF berhasil di-download.");
    } catch (error) {
      console.error(error);
      setStatus("Failed", "error");
      writeLog(`PDF gagal dibuat: ${error.message}`);
    }
  }

  function collectFormData() {
    const raw = new FormData(form);
    const formData = Object.fromEntries(raw.entries());

    if (!formData.totalCommission && formData.commissionRate) {
      formData.totalCommission = formData.commissionRate;
    }

    formData.totalCommission = Number(formData.totalCommission || 0);
    formData.commissionRate = Number(formData.commissionRate || 0);

    return {
      formData,
      recipients: {
        to: defaultRecipients.to,
        cc: defaultRecipients.cc || []
      },
      options: {
        generatePdf: document.getElementById("generatePdf").checked,
        createGmailDraft: document.getElementById("createGmailDraft").checked,
        logToSheets: document.getElementById("logToSheets").checked
      }
    };
  }

  async function generatePdfAttachment(formData) {
    if (!PDFDocument) {
      throw new Error("pdf-lib gagal dimuat.");
    }

    const templateFile = templateInput.files[0];
    if (!templateFile) {
      throw new Error("Upload template PDF dulu sebelum generate PDF.");
    }

    const buffer = await templateFile.arrayBuffer();
    const pdfDoc = await PDFDocument.load(buffer);
    const formDoc = pdfDoc.getForm();
    const fieldMap = config.pdfFieldMap || {};

    Object.entries(fieldMap).forEach(([formKey, pdfFieldName]) => {
      const value = formData[formKey];
      if (value === undefined || value === null || pdfFieldName === "") {
        return;
      }

      try {
        const field = formDoc.getTextField(pdfFieldName);
        field.setText(String(value));
      } catch (textFieldError) {
        try {
          const field = formDoc.getField(pdfFieldName);
          if (typeof field.setText === "function") {
            field.setText(String(value));
          }
        } catch (fieldError) {
          console.warn(`Field PDF tidak ditemukan: ${pdfFieldName}`);
        }
      }
    });

    formDoc.flatten();
    const bytes = await pdfDoc.save();
    const filename = `commission-${formData.submissionId}.pdf`;

    return {
      filename,
      mimeType: "application/pdf",
      bytes,
      base64: arrayBufferToBase64(bytes)
    };
  }

  async function submitToAppsScript(payload, pdfAttachment) {
    const apiBaseUrl = config.apiBaseUrl;

    if (!apiBaseUrl || apiBaseUrl.includes("PASTE_YOUR_APPS_SCRIPT")) {
      throw new Error("Isi apiBaseUrl di config.js dengan URL Apps Script web app.");
    }

    writeLog("Mengirim data ke Google Apps Script...");

    const response = await fetch(apiBaseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8"
      },
      body: JSON.stringify({
        action: "submitCommission",
        payload,
        pdfAttachment
      })
    });

    const result = await response.json();
    if (!response.ok || !result.ok) {
      throw new Error(result.message || "Request ke Apps Script gagal.");
    }

    writeLog(JSON.stringify(result, null, 2));
  }

  function buildSubmissionId() {
    const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    return `COM-${stamp}-${rand}`;
  }

  async function handleAgentMasterUpload(event) {
    const file = event.target.files[0];
    if (!file) {
      return;
    }

    try {
      const text = await file.text();
      agentMaster = parseAgentMaster(text, file.name);
      populateAgentList(agentMaster);
      writeLog(`Master agen dimuat: ${agentMaster.length} data.`);
      handleAgentSelection();
    } catch (error) {
      console.error(error);
      writeLog(`Master agen gagal dimuat: ${error.message}`);
    }
  }

  function handleAgentSelection() {
    const lookupName = String(agentNameInput.value || "").trim().toLowerCase();
    if (!lookupName || !agentMaster.length) {
      return;
    }

    const match = agentMaster.find((item) => String(item.agentName || "").trim().toLowerCase() === lookupName);
    if (!match) {
      return;
    }

    bankNameInput.value = match.bankName || bankNameInput.value;
    accountNameInput.value = match.accountName || accountNameInput.value;
    accountNumberInput.value = match.accountNumber || accountNumberInput.value;

    if (match.commissionRate && !commissionRateInput.value) {
      commissionRateInput.value = match.commissionRate;
    }

    const commissionTypeInput = document.getElementById("commissionType");
    const brandInput = document.getElementById("brand");
    if (match.commissionType && !commissionTypeInput.value) {
      commissionTypeInput.value = match.commissionType;
    }
    if (match.brand && !brandInput.value) {
      brandInput.value = match.brand;
    }

    writeLog(`Detail agen ditemukan untuk ${match.agentName}.`);
  }

  async function loadAgentMasterFromApi() {
    const apiBaseUrl = config.apiBaseUrl;
    if (!apiBaseUrl || apiBaseUrl.includes("PASTE_YOUR_APPS_SCRIPT")) {
      writeLog("Agent Master API belum aktif. Upload CSV/JSON masih bisa dipakai.");
      return;
    }

    try {
      const url = `${apiBaseUrl}?action=getAgentMaster`;
      const response = await fetch(url, { method: "GET" });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        throw new Error(result.message || "Gagal mengambil Agent Master.");
      }

      applyAgentMasterItems(result.items, "Google Sheets");
    } catch (error) {
      console.error(error);
      writeLog(`Agent Master API fetch gagal: ${error.message}. Coba fallback...`);

      try {
        const result = await loadAgentMasterViaJsonp(apiBaseUrl);
        if (!result.ok) {
          throw new Error(result.message || "Fallback Agent Master gagal.");
        }

        applyAgentMasterItems(result.items, "Google Sheets fallback");
      } catch (jsonpError) {
        console.error(jsonpError);
        writeLog(`Agent Master API gagal dibaca: ${jsonpError.message}`);
      }
    }
  }

  function applyAgentMasterItems(items, sourceLabel) {
    agentMaster = Array.isArray(items) ? items : [];
    populateAgentList(agentMaster);
    writeLog(`Agent Master dari ${sourceLabel} dimuat: ${agentMaster.length} data.`);
    handleAgentSelection();
  }

  function loadAgentMasterViaJsonp(apiBaseUrl) {
    return new Promise((resolve, reject) => {
      const callbackName = `agentMasterCallback_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const script = document.createElement("script");
      const cleanup = () => {
        delete window[callbackName];
        script.remove();
      };

      window[callbackName] = (payload) => {
        cleanup();
        resolve(payload);
      };

      script.onerror = () => {
        cleanup();
        reject(new Error("JSONP request gagal."));
      };

      script.src = `${apiBaseUrl}?action=getAgentMaster&callback=${encodeURIComponent(callbackName)}`;
      document.body.appendChild(script);
    });
  }

  function parseAgentMaster(text, fileName) {
    if (/\.json$/i.test(fileName)) {
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) {
        throw new Error("JSON master agen harus berupa array.");
      }
      return parsed;
    }

    const rows = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (rows.length < 2) {
      throw new Error("CSV master agen minimal punya header dan satu row data.");
    }

    const headers = splitCsvLine(rows[0]).map((value) => value.trim());
    return rows.slice(1).map((line) => {
      const values = splitCsvLine(line);
      const entry = {};

      headers.forEach((header, index) => {
        entry[header] = (values[index] || "").trim();
      });

      return entry;
    });
  }

  function splitCsvLine(line) {
    const result = [];
    let current = "";
    let inQuotes = false;

    for (let index = 0; index < line.length; index += 1) {
      const char = line[index];
      if (char === '"') {
        const nextChar = line[index + 1];
        if (inQuotes && nextChar === '"') {
          current += '"';
          index += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === "," && !inQuotes) {
        result.push(current);
        current = "";
      } else {
        current += char;
      }
    }

    result.push(current);
    return result;
  }

  function populateAgentList(items) {
    agentList.innerHTML = items
      .map((item) => `<option value="${escapeHtml(item.agentName || "")}"></option>`)
      .join("");
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function arrayBufferToBase64(bytes) {
    let binary = "";
    const len = bytes.length;

    for (let i = 0; i < len; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }

    return window.btoa(binary);
  }

  function triggerDownload(bytes, filename) {
    const blob = new Blob([bytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  function setStatus(text, tone) {
    statusPill.textContent = text;
    statusPill.className = `status-pill ${tone || ""}`.trim();
  }

  function writeLog(message) {
    const current = resultLog.textContent.trim();
    const next = current === "Belum ada proses." ? "" : `${current}\n`;
    resultLog.textContent = `${next}[${new Date().toLocaleTimeString()}] ${message}`.trim();
  }
})();
