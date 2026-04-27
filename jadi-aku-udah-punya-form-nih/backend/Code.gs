var SETTINGS = {
  SPREADSHEET_ID: "1QP4fXB4L0IvkGgB0_Ef-J5HL9aR9-wU7o8xVlnoIjdg",
  SHEET_NAME: "Commission Log",
  AGENT_MASTER_SHEET_NAME: "Agent Master",
  PRIMARY_TO: "shota.hani@mo-vus.com",
  DEFAULT_CC: [
    "michihito.kitaguchi@mo-vus.com",
    "corporate@mo-vus.com",
    "muhammad.farhan@mo-vus.com",
    "m.rois.am@mo-vus.com",
    "muhammad.wildan.machbubil.haq@mo-vus.com",
    "syahdy.dharmawan@mo-vus.com",
    "benetta.swasti.aditami@mo-vus.com"
  ]
};

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) || "";
    var callback = (e && e.parameter && e.parameter.callback) || "";
    if (action === "getAgentMaster") {
      return respond_({
        ok: true,
        items: getAgentMasterItems_()
      }, callback);
    }

    return respond_({ ok: false, message: "Unknown action." }, callback);
  } catch (error) {
    var callback = (e && e.parameter && e.parameter.callback) || "";
    return respond_({ ok: false, message: error.message }, callback);
  }
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents || "{}");
    if (body.action !== "submitCommission") {
      return jsonResponse({ ok: false, message: "Unknown action." }, 400);
    }

    var payload = body.payload || {};
    var formData = payload.formData || {};
    var options = payload.options || {};
    var recipients = payload.recipients || {};
    var pdfAttachment = body.pdfAttachment || null;

    var rowNumber = null;
    var draftId = null;

    ensureSheetHeader_();
    ensureAgentMasterHeader_();

    if (options.logToSheets) {
      rowNumber = appendCommissionRow_(formData, recipients);
    }

    if (options.createGmailDraft) {
      draftId = createCommissionDraft_(formData, recipients, pdfAttachment);
    }

    return jsonResponse({
      ok: true,
      message: "Submission processed.",
      submissionId: formData.submissionId,
      rowNumber: rowNumber,
      draftId: draftId
    });
  } catch (error) {
    return jsonResponse({ ok: false, message: error.message }, 500);
  }
}

function createCommissionDraft_(formData, recipients, pdfAttachment) {
  var to = (recipients && recipients.to) || SETTINGS.PRIMARY_TO;
  var cc = ((recipients && recipients.cc) || SETTINGS.DEFAULT_CC).join(",");
  var subject =
    "Commission - " +
    formData.agentName +
    " - " +
    formData.commissionType +
    " - " +
    formData.submissionId;

  var body = [
    "Dear Team,",
    "",
    "Please review the commission submission below.",
    "",
    "Submission ID: " + formData.submissionId,
    "Tipe Form: " + (formData.formType || "-"),
    "Tanggal Pengajuan: " + formData.submissionDate,
    "Jenis Komisi: " + formData.commissionType,
    "Nama Agen: " + formData.agentName,
    "Nama Klien / Deal: " + formData.dealName,
    "Brand: " + (formData.brand || "-"),
    "Type of Car: " + (formData.carType || "-"),
    "Customer / Submission Date: " + (formData.customerSubmissionDate || "-"),
    "Customer / Referral Details: " + (formData.customerDetails || "-"),
    "Rate Komisi: " + formData.currency + " " + (formData.commissionRate || 0),
    "Total Komisi: " + formData.currency + " " + formData.totalCommission,
    "Periode: " + formData.period,
    "Bank Name: " + (formData.bankName || "-"),
    "Account Name: " + (formData.accountName || "-"),
    "Account Number: " + (formData.accountNumber || "-"),
    "Keterangan: " + (formData.notes || "-"),
    "",
    "Please reply with the word approve if this commission is approved.",
    "",
    "Thank you."
  ].join("\n");

  var options = { cc: cc };
  if (pdfAttachment && pdfAttachment.base64) {
    options.attachments = [
      Utilities.newBlob(
        Utilities.base64Decode(pdfAttachment.base64),
        pdfAttachment.mimeType || MimeType.PDF,
        pdfAttachment.filename || "commission.pdf"
      )
    ];
  }

  var draft = GmailApp.createDraft(to, subject, body, options);
  return draft.getId();
}

function appendCommissionRow_(formData, recipients) {
  var sheet = getSheet_();
  var row = [
    new Date(),
    formData.submissionId,
    formData.formType || "",
    formData.submissionDate,
    formData.commissionType,
    formData.agentName,
    formData.dealName,
    formData.brand || "",
    formData.carType || "",
    formData.customerSubmissionDate || "",
    formData.customerDetails || "",
    formData.commissionRate || 0,
    formData.totalCommission,
    formData.currency,
    formData.period,
    formData.bankName || "",
    formData.accountName || "",
    formData.accountNumber || "",
    formData.notes || "",
    "pending",
    (recipients && recipients.to) || SETTINGS.PRIMARY_TO,
    ((recipients && recipients.cc) || SETTINGS.DEFAULT_CC).join(", ")
  ];

  sheet.appendRow(row);
  return sheet.getLastRow();
}

function syncApprovedCommissions() {
  ensureSheetHeader_();
  ensureAgentMasterHeader_();

  var sheet = getSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return;
  }

  var query = 'in:anywhere subject:commission "approve" newer_than:180d';
  var threads = GmailApp.search(query, 0, 100);
  if (!threads.length) {
    return;
  }

  var dataRange = sheet.getRange(2, 1, lastRow - 1, 22);
  var values = dataRange.getValues();
  var statusMap = {};

  values.forEach(function (row, index) {
    statusMap[row[1]] = {
      rowNumber: index + 2,
      status: row[19]
    };
  });

  threads.forEach(function (thread) {
    var messages = thread.getMessages();
    messages.forEach(function (message) {
      var subject = String(message.getSubject() || "");
      var body = String(message.getPlainBody() || "");
      if (!/commission/i.test(subject) || !/approve/i.test(body)) {
        return;
      }

      var submissionId = extractSubmissionId_(subject + "\n" + body);
      if (!submissionId || !statusMap[submissionId]) {
        return;
      }

      var target = statusMap[submissionId];
      if (String(target.status).toLowerCase() === "approved") {
        return;
      }

      sheet.getRange(target.rowNumber, 20).setValue("approved");
    });
  });
}

function extractSubmissionId_(text) {
  var match = String(text || "").match(/COM-\d{14}-[A-Z0-9]{4}/i);
  return match ? match[0].toUpperCase() : "";
}

function ensureSheetHeader_() {
  var sheet = getSheet_();
  if (sheet.getLastRow() > 0) {
    return;
  }

  sheet.appendRow([
    "Created At",
    "Submission ID",
    "Form Type",
    "Submission Date",
    "Commission Type",
    "Agent Name",
    "Deal Name",
    "Brand",
    "Car Type",
    "Customer Submission Date",
    "Customer Details",
    "Commission Rate",
    "Total Commission",
    "Currency",
    "Period",
    "Bank Name",
    "Account Name",
    "Account Number",
    "Notes",
    "Status",
    "Email To",
    "Email CC"
  ]);
}

function ensureAgentMasterHeader_() {
  var sheet = getAgentMasterSheet_();
  if (sheet.getLastRow() > 0) {
    return;
  }

  sheet.appendRow([
    "Agent Name",
    "Bank Name",
    "Account Name",
    "Account Number",
    "Commission Rate",
    "Commission Type",
    "Brand",
    "Notes",
    "Active"
  ]);
}

function getSheet_() {
  var spreadsheet = SpreadsheetApp.openById(SETTINGS.SPREADSHEET_ID);
  var sheet = spreadsheet.getSheetByName(SETTINGS.SHEET_NAME);
  return sheet || spreadsheet.insertSheet(SETTINGS.SHEET_NAME);
}

function getAgentMasterSheet_() {
  var spreadsheet = SpreadsheetApp.openById(SETTINGS.SPREADSHEET_ID);
  var sheet = spreadsheet.getSheetByName(SETTINGS.AGENT_MASTER_SHEET_NAME);
  return sheet || spreadsheet.insertSheet(SETTINGS.AGENT_MASTER_SHEET_NAME);
}

function getAgentMasterItems_() {
  ensureAgentMasterHeader_();

  var sheet = getAgentMasterSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return [];
  }

  var values = sheet.getRange(2, 1, lastRow - 1, 9).getValues();
  return values
    .filter(function (row) {
      var agentName = String(row[0] || "").trim();
      var active = String(row[8] || "").trim().toLowerCase();
      return agentName && active !== "false" && active !== "no" && active !== "0";
    })
    .map(function (row) {
      return {
        agentName: row[0],
        bankName: row[1],
        accountName: row[2],
        accountNumber: row[3],
        commissionRate: row[4],
        commissionType: row[5],
        brand: row[6],
        notes: row[7],
        active: row[8]
      };
    });
}

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function respond_(payload, callback) {
  if (callback) {
    return ContentService.createTextOutput(
      callback + "(" + JSON.stringify(payload) + ");"
    ).setMimeType(ContentService.MimeType.JAVASCRIPT);
  }

  return jsonResponse(payload);
}
