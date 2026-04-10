/**
 * E-Signature Tool — Backend Server
 *
 * Lightweight Express server that:
 *  1. Serves static files (index.html, style.css, app.js)
 *  2. Serves the admin dashboard at /admin
 *  3. Exposes POST /api/agreements/sign
 *  4. Exposes GET  /api/agreements (list all)
 *  5. Captures IP address server-side
 *  6. Validates the payload
 *  7. Saves each signed agreement as a timestamped JSON file in data/
 *  8. Sends email notification on new signatures via Nodemailer
 */

const express = require('express');
const path = require('path');
const fs = require('fs');
const nodemailer = require('nodemailer');
const multer = require('multer');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const DOCS_DIR = path.join(__dirname, 'documents');

// Ensure directories exist
[DATA_DIR, DOCS_DIR].forEach(d => { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); });

// Multer config for PDF uploads
const docUpload = multer({
    storage: multer.diskStorage({
        destination: (req, file, cb) => cb(null, DOCS_DIR),
        filename: (req, file, cb) => {
            const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
            cb(null, Date.now() + '_' + safe);
        }
    }),
    fileFilter: (req, file, cb) => {
        if (file.mimetype === 'application/pdf') cb(null, true);
        else cb(new Error('Only PDF files are allowed'));
    },
    limits: { fileSize: 20 * 1024 * 1024 }
});

// ———————————————————————————————————
// Email Configuration (Nodemailer)
// ———————————————————————————————————

/**
 * SETUP INSTRUCTIONS:
 * -------------------
 * To enable email notifications, update the SMTP settings below.
 *
 * Option A: Gmail with App Password
 *   1. Go to https://myaccount.google.com/apppasswords
 *   2. Generate an App Password for "Mail"
 *   3. Set SMTP_USER to your Gmail address
 *   4. Set SMTP_PASS to the 16-character App Password
 *
 * Option B: Any SMTP provider (Outlook, SendGrid, etc.)
 *   1. Update SMTP_HOST and SMTP_PORT for your provider
 *   2. Set SMTP_USER and SMTP_PASS accordingly
 *
 * You can set these as environment variables or edit them directly below.
 */

const EMAIL_CONFIG = {
    enabled: true,                                          // Set to false to disable emails
    notifyTo: 'akshay.raut@kyaani.com',                   // Recipient email
    smtpHost: process.env.SMTP_HOST || 'smtp.gmail.com',  // SMTP server
    smtpPort: parseInt(process.env.SMTP_PORT || '587'),    // SMTP port (587 for TLS, 465 for SSL)
    smtpSecure: false,                                      // true for port 465, false for 587
    smtpUser: process.env.SMTP_USER || '',                 // Your email address
    smtpPass: process.env.SMTP_PASS || '',                 // Your email/app password
};

let transporter = null;

if (EMAIL_CONFIG.enabled && EMAIL_CONFIG.smtpUser && EMAIL_CONFIG.smtpPass) {
    transporter = nodemailer.createTransport({
        host: EMAIL_CONFIG.smtpHost,
        port: EMAIL_CONFIG.smtpPort,
        secure: EMAIL_CONFIG.smtpSecure,
        auth: {
            user: EMAIL_CONFIG.smtpUser,
            pass: EMAIL_CONFIG.smtpPass,
        },
    });

    // Verify connection on startup
    transporter.verify()
        .then(() => console.log('📧  Email notifications: ENABLED (' + EMAIL_CONFIG.smtpUser + ')'))
        .catch((err) => {
            console.warn('⚠️  Email connection failed — notifications disabled.');
            console.warn('   Error:', err.message);
            console.warn('   Tip: Check SMTP_USER and SMTP_PASS in server.js or environment variables.');
            transporter = null;
        });
} else {
    console.log('📧  Email notifications: DISABLED (no SMTP credentials configured)');
    console.log('   To enable: set SMTP_USER and SMTP_PASS in server.js or as environment variables.');
}

/**
 * Send notification email when an agreement is signed.
 */
async function sendSignatureNotification(record, filename) {
    if (!transporter) return;

    // Extract signature as a CID attachment for inline display
    let attachments = [];
    let signatureHtml = '<p style="color:#94a3b8;font-size:13px;">No signature image available</p>';

    if (record.signature_data && record.signature_data.startsWith('data:image')) {
        const base64Data = record.signature_data.split(',')[1];
        attachments.push({
            filename: 'signature.png',
            content: base64Data,
            encoding: 'base64',
            cid: 'signature@esign',
        });
        signatureHtml = '<img src="cid:signature@esign" alt="Signature" style="max-width:300px;border-radius:8px;" />';
    }

    const signedAt = new Date(record.timestamp).toLocaleString('en-US', {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
        hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short'
    });

    const html = `
    <div style="font-family:'Inter',Arial,sans-serif;max-width:600px;margin:0 auto;background:#f8fafc;padding:32px 20px;">
      <div style="background:#ffffff;border-radius:16px;padding:32px;box-shadow:0 4px 16px rgba(15,23,42,0.08);">
        <div style="text-align:center;margin-bottom:24px;">
          <div style="width:56px;height:56px;border-radius:12px;background:linear-gradient(135deg,hsl(152,60%,46%),hsl(152,60%,36%));display:inline-flex;align-items:center;justify-content:center;">
            <span style="color:white;font-size:28px;">✓</span>
          </div>
        </div>
        <h1 style="font-size:20px;font-weight:700;color:#0f172a;text-align:center;margin:0 0 4px;">New Agreement Signed</h1>
        <p style="font-size:14px;color:#64748b;text-align:center;margin:0 0 24px;">A service provider has signed the agreement.</p>

        <table style="width:100%;border-collapse:collapse;margin-bottom:20px;">
          <tr>
            <td style="padding:10px 0;font-size:12px;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:0.5px;border-bottom:1px solid #e2e8f0;">Provider ID</td>
            <td style="padding:10px 0;font-size:14px;color:#1e293b;font-weight:600;text-align:right;border-bottom:1px solid #e2e8f0;">${record.provider_id}</td>
          </tr>
          <tr>
            <td style="padding:10px 0;font-size:12px;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:0.5px;border-bottom:1px solid #e2e8f0;">Agreement</td>
            <td style="padding:10px 0;font-size:14px;color:#1e293b;text-align:right;border-bottom:1px solid #e2e8f0;">Service Provider Agreement ${record.agreement_version}</td>
          </tr>
          <tr>
            <td style="padding:10px 0;font-size:12px;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:0.5px;border-bottom:1px solid #e2e8f0;">Signed At</td>
            <td style="padding:10px 0;font-size:14px;color:#1e293b;text-align:right;border-bottom:1px solid #e2e8f0;">${signedAt}</td>
          </tr>
          <tr>
            <td style="padding:10px 0;font-size:12px;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:0.5px;border-bottom:1px solid #e2e8f0;">IP Address</td>
            <td style="padding:10px 0;font-size:14px;color:#1e293b;font-family:monospace;text-align:right;border-bottom:1px solid #e2e8f0;">${record.ip_address}</td>
          </tr>
          <tr>
            <td style="padding:10px 0;font-size:12px;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:0.5px;">User Agent</td>
            <td style="padding:10px 0;font-size:12px;color:#64748b;text-align:right;word-break:break-all;">${record.user_agent}</td>
          </tr>
        </table>

        <div style="background:#f8fafc;border-radius:12px;padding:16px;text-align:center;margin-bottom:16px;">
          <p style="font-size:12px;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:0.5px;margin:0 0 12px;">Signature</p>
          ${signatureHtml}
        </div>

        <p style="font-size:12px;color:#94a3b8;text-align:center;margin:0;">
          Record saved as: ${filename}
        </p>
      </div>
      <p style="font-size:11px;color:#cbd5e1;text-align:center;margin-top:16px;">
        E-Signature Tool — Automated notification
      </p>
    </div>
  `;

    try {
        await transporter.sendMail({
            from: `"E-Signature Tool" <${EMAIL_CONFIG.smtpUser}>`,
            to: EMAIL_CONFIG.notifyTo,
            subject: `✅ Agreement Signed — ${record.provider_id} (${record.agreement_version})`,
            html: html,
            attachments: attachments,
        });
        console.log('📧  Notification email sent to', EMAIL_CONFIG.notifyTo);
    } catch (err) {
        console.error('⚠️  Failed to send notification email:', err.message);
    }
}

// ———————————————————————————————————
// Middleware
// ———————————————————————————————————

// Trust proxy for accurate IP behind reverse proxies (Nginx, Cloudflare, etc.)
app.set('trust proxy', true);

// Parse JSON bodies (limit to 10MB for base64 signature images)
app.use(express.json({ limit: '10mb' }));

// Serve static files from the project root
app.use(express.static(path.join(__dirname)));
app.use('/documents', express.static(DOCS_DIR));

// ———————————————————————————————————
// Page: Admin Dashboard
// ———————————————————————————————————

app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'admin.html'));
});

// ———————————————————————————————————
// Page: Landing Page
// ———————————————————————————————————

app.get('/landing', (req, res) => {
    res.sendFile(path.join(__dirname, 'landing.html'));
});

// ———————————————————————————————————
// Page: Book a Service
// ———————————————————————————————————

app.get('/book', (req, res) => {
    res.sendFile(path.join(__dirname, 'book.html'));
});

// ———————————————————————————————————
// Page: Become a Provider
// ———————————————————————————————————

app.get('/provider', (req, res) => {
    res.sendFile(path.join(__dirname, 'provider.html'));
});

// ———————————————————————————————————
// API: Submit a Booking
// ———————————————————————————————————

const BOOKINGS_DIR = path.join(DATA_DIR, 'bookings');
const APPLICATIONS_DIR = path.join(DATA_DIR, 'applications');
[BOOKINGS_DIR, APPLICATIONS_DIR].forEach(d => { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); });

app.post('/api/bookings', (req, res) => {
    const { service, name, email, phone, neighborhood, address, date, time, notes, timestamp } = req.body;
    const missing = [];
    if (!service) missing.push('service');
    if (!name) missing.push('name');
    if (!email) missing.push('email');
    if (!phone) missing.push('phone');
    if (!neighborhood) missing.push('neighborhood');
    if (!date) missing.push('date');
    if (!time) missing.push('time');
    if (missing.length > 0) {
        return res.status(400).json({ error: `Missing: ${missing.join(', ')}` });
    }

    const reference = 'AYO-' + Date.now().toString(36).toUpperCase();
    const record = { reference, service, name, email, phone, neighborhood, address, date, time, notes, timestamp, ip: req.ip, created_at: new Date().toISOString() };
    const filename = `booking_${reference}_${Date.now()}.json`;
    try {
        fs.writeFileSync(path.join(BOOKINGS_DIR, filename), JSON.stringify(record, null, 2));
        console.log(`📅  New booking: ${reference} — ${service} for ${name} on ${date} at ${time}`);
        return res.status(201).json({ success: true, reference });
    } catch (err) {
        console.error('Failed to save booking:', err);
        return res.status(500).json({ error: 'Failed to save booking.' });
    }
});

// ———————————————————————————————————
// API: Provider Application
// ———————————————————————————————————

app.post('/api/providers/apply', (req, res) => {
    const { name, email, phone, neighborhood, services, experience, bio, timestamp } = req.body;
    const missing = [];
    if (!name) missing.push('name');
    if (!email) missing.push('email');
    if (!phone) missing.push('phone');
    if (!neighborhood) missing.push('neighborhood');
    if (!services || !services.length) missing.push('services');
    if (!experience) missing.push('experience');
    if (missing.length > 0) {
        return res.status(400).json({ error: `Missing: ${missing.join(', ')}` });
    }

    const reference = 'PRO-' + Date.now().toString(36).toUpperCase();
    const record = { reference, name, email, phone, neighborhood, services, experience, bio, timestamp, ip: req.ip, created_at: new Date().toISOString() };
    const filename = `application_${reference}_${Date.now()}.json`;
    try {
        fs.writeFileSync(path.join(APPLICATIONS_DIR, filename), JSON.stringify(record, null, 2));
        console.log(`🤝  New provider application: ${reference} — ${name} (${services.join(', ')})`);
        return res.status(201).json({ success: true, reference });
    } catch (err) {
        console.error('Failed to save application:', err);
        return res.status(500).json({ error: 'Failed to save application.' });
    }
});

// ———————————————————————————————————
// API: List All Agreements
// ———————————————————————————————————


app.get('/api/agreements', (req, res) => {
    try {
        const files = fs.readdirSync(DATA_DIR)
            .filter(f => f.endsWith('.json'))
            .sort();

        const agreements = files.map(filename => {
            const raw = fs.readFileSync(path.join(DATA_DIR, filename), 'utf-8');
            const data = JSON.parse(raw);
            data._filename = filename;
            return data;
        });

        return res.json(agreements);
    } catch (err) {
        console.error('Failed to list agreements:', err);
        return res.status(500).json({ error: 'Failed to read agreements.' });
    }
});

// ———————————————————————————————————
// API: Document Management (Upload, List, Delete)
// ———————————————————————————————————

app.post('/api/documents/upload', docUpload.array('documents', 10), (req, res) => {
    if (!req.files || req.files.length === 0) {
        return res.status(400).json({ error: 'No files uploaded' });
    }
    const uploaded = req.files.map(f => ({
        originalName: f.originalname,
        filename: f.filename,
        size: f.size
    }));
    console.log(`📄  ${uploaded.length} document(s) uploaded`);
    return res.json({ success: true, files: uploaded });
});

app.get('/api/documents', (req, res) => {
    try {
        const files = fs.readdirSync(DOCS_DIR).filter(f => f.endsWith('.pdf'));
        const docs = files.map(f => {
            const stat = fs.statSync(path.join(DOCS_DIR, f));
            const displayName = f.replace(/^\d+_/, '').replace(/_/g, ' ').replace(/\.pdf$/i, '');
            return { filename: f, displayName, size: stat.size, uploadedAt: stat.mtime };
        }).sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
        return res.json(docs);
    } catch (err) {
        return res.status(500).json({ error: 'Failed to list documents' });
    }
});

app.delete('/api/documents/:filename', (req, res) => {
    const filePath = path.join(DOCS_DIR, path.basename(req.params.filename));
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Not found' });
    fs.unlinkSync(filePath);
    console.log(`🗑️  Document deleted: ${req.params.filename}`);
    return res.json({ success: true });
});

// ———————————————————————————————————
// API: Sign Agreement
// ———————————————————————————————————

app.post('/api/agreements/sign', async (req, res) => {
    const { provider_id, full_name, agreement_version, timestamp, user_agent, signature_data } = req.body;

    // --- Validation ---
    const missing = [];
    if (!provider_id) missing.push('provider_id');
    if (!full_name) missing.push('full_name');
    if (!agreement_version) missing.push('agreement_version');
    if (!timestamp) missing.push('timestamp');
    if (!user_agent) missing.push('user_agent');
    if (!signature_data) missing.push('signature_data');

    if (missing.length > 0) {
        return res.status(400).json({
            success: false,
            error: `Missing required fields: ${missing.join(', ')}`
        });
    }

    // --- Capture IP address server-side ---
    const ip_address = req.headers['x-forwarded-for']
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.ip;

    // --- Build the full legal record ---
    const record = {
        provider_id,
        full_name,
        agreement_version,
        timestamp,
        user_agent,
        ip_address,
        signature_data,
        server_received_at: new Date().toISOString()
    };

    // --- Save to disk ---
    const safeTimestamp = timestamp.replace(/[:.]/g, '-');
    const filename = `agreement_${provider_id}_${safeTimestamp}.json`;
    const filepath = path.join(DATA_DIR, filename);

    try {
        fs.writeFileSync(filepath, JSON.stringify(record, null, 2), 'utf-8');

        console.log('═══════════════════════════════════════');
        console.log('✅  AGREEMENT SIGNED AND SAVED');
        console.log('═══════════════════════════════════════');
        console.log('Provider ID  :', record.provider_id);
        console.log('Full Name    :', record.full_name);
        console.log('Version      :', record.agreement_version);
        console.log('Signed At    :', record.timestamp);
        console.log('IP Address   :', record.ip_address);
        console.log('User Agent   :', record.user_agent.substring(0, 80) + '…');
        console.log('Saved To     :', filepath);
        console.log('═══════════════════════════════════════');

        // --- Send email notification (async, non-blocking) ---
        sendSignatureNotification(record, filename).catch(() => { });

        return res.status(201).json({
            success: true,
            message: 'Agreement signed and recorded successfully.',
            record_id: filename
        });
    } catch (err) {
        console.error('❌  Failed to save agreement:', err);
        return res.status(500).json({
            success: false,
            error: 'Failed to save agreement record. Please try again.'
        });
    }
});

// ———————————————————————————————————
// Start Server
// ———————————————————————————————————

app.listen(PORT, () => {
    console.log(`\n🚀  E-Signature server running at http://localhost:${PORT}`);
    console.log(`📊  Admin dashboard at http://localhost:${PORT}/admin\n`);
});
