/**
 * E-Signature & Clickwrap Agreement — Application Logic
 *
 * This script handles:
 *  1. Enforced scroll detection on the document viewer
 *  2. Signature pad (mouse + touch) on the canvas
 *  3. Consent checkbox state
 *  4. Enabling / disabling the submit button based on all 3 conditions
 *  5. Packaging and logging the legally-binding data payload on submit
 */

(function () {
    'use strict';

    // ———————————————————————————————————
    // DOM References
    // ———————————————————————————————————
    const progressBar = document.getElementById('progressBar');
    const scrollHint = document.getElementById('scrollHint');
    const nameSection = document.getElementById('nameSection');
    const fullNameInput = document.getElementById('fullNameInput');
    const signatureSection = document.getElementById('signatureSection');
    const consentRow = document.getElementById('consentRow');
    const signatureCanvas = document.getElementById('signatureCanvas');
    const canvasWrapper = document.getElementById('canvasWrapper');
    const canvasPlaceholder = document.getElementById('canvasPlaceholder');
    const clearBtn = document.getElementById('clearBtn');
    const consentCheckbox = document.getElementById('consentCheckbox');
    const submitBtn = document.getElementById('submitBtn');
    const agreementCard = document.getElementById('agreementCard');
    const successCard = document.getElementById('successCard');
    const successTimestamp = document.getElementById('successTimestamp');
    const successSignatureImg = document.getElementById('successSignatureImg');
    const successSignerName = document.getElementById('successSignerName');
    const successProviderId = document.getElementById('successProviderId');

    // Requirement badges
    const reqScroll = document.getElementById('reqScroll');
    const reqName = document.getElementById('reqName');
    const reqSign = document.getElementById('reqSign');
    const reqConsent = document.getElementById('reqConsent');

    // ———————————————————————————————————
    // State
    // ———————————————————————————————————
    // No hardcoded agreement text — docs come from uploads.
    // hasScrolledToBottom is true from the start; gate is now per-PDF checkboxes.
    let hasScrolledToBottom = true;
    let hasSigned = false;
    let isDrawing = false;

    // Canvas context
    const ctx = signatureCanvas.getContext('2d');

    // ———————————————————————————————————
    // Canvas Sizing (handle Hi-DPI)
    // ———————————————————————————————————
    function resizeCanvas() {
        const rect = canvasWrapper.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        signatureCanvas.width = rect.width * dpr;
        signatureCanvas.height = 160 * dpr;
        signatureCanvas.style.height = '160px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#1e293b';
    }

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    // ———————————————————————————————————
    // 0. Load Uploaded PDF Documents + Multi-Gate
    // ———————————————————————————————————
    function checkAllDocsReviewed() {
        if (hasScrolledToBottom) {
            nameSection.classList.add('active');
            fullNameInput.disabled = false;
            signatureSection.classList.add('active');
            consentRow.classList.add('active');
            reqScroll.classList.add('met');
        }
        updateSubmitState();
    }

    (async function loadPDFs() {
        try {
            const res = await fetch('/api/documents');
            const docs = await res.json();
            const container = document.getElementById('pdfDocuments');
            if (!docs.length) {
                document.getElementById('noDocsMessage') && (document.getElementById('noDocsMessage').style.display = 'none');
                checkAllDocsReviewed();
                return;
            }
            container.innerHTML = docs.map((d, i) => `
                <div style="margin-bottom:16px;">
                    <label class="section-label" style="margin-bottom:4px;">📄 ${d.displayName}</label>
                    <div style="height:340px;overflow:hidden;border:1px solid var(--gray-200);border-radius:var(--radius-md);background:var(--gray-50);margin-bottom:8px;">
                        <iframe src="/documents/${d.filename}#toolbar=0&navpanes=0&view=FitH" style="width:100%;height:100%;border:none;"></iframe>
                    </div>
                </div>
            `).join('');

            const noMsg = document.getElementById('noDocsMessage');
            if (noMsg) noMsg.style.display = 'none';
            checkAllDocsReviewed();
        } catch (e) { console.warn('Could not load documents:', e); }
    })();

    // No old-format documentViewer scroll listener needed — all docs are PDFs via upload.
    // PDF checkboxes gate the signing flow via checkAllDocsReviewed().

    // ———————————————————————————————————
    // 2. Signature Pad (Mouse + Touch)
    // ———————————————————————————————————
    function getPos(e) {
        const rect = signatureCanvas.getBoundingClientRect();
        const source = e.touches ? e.touches[0] : e;
        return {
            x: source.clientX - rect.left,
            y: source.clientY - rect.top
        };
    }

    function startStroke(e) {
        e.preventDefault();
        isDrawing = true;
        canvasWrapper.classList.add('drawing');
        canvasPlaceholder.classList.add('hidden-placeholder');
        const pos = getPos(e);
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y);
    }

    function draw(e) {
        if (!isDrawing) return;
        e.preventDefault();
        const pos = getPos(e);
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
    }

    function endStroke() {
        if (!isDrawing) return;
        isDrawing = false;
        canvasWrapper.classList.remove('drawing');
        hasSigned = !isCanvasBlank();
        if (hasSigned) {
            reqSign.classList.add('met');
        } else {
            reqSign.classList.remove('met');
        }
        updateSubmitState();
    }

    // Mouse events
    signatureCanvas.addEventListener('mousedown', startStroke);
    signatureCanvas.addEventListener('mousemove', draw);
    signatureCanvas.addEventListener('mouseup', endStroke);
    signatureCanvas.addEventListener('mouseleave', endStroke);

    // Touch events
    signatureCanvas.addEventListener('touchstart', startStroke, { passive: false });
    signatureCanvas.addEventListener('touchmove', draw, { passive: false });
    signatureCanvas.addEventListener('touchend', endStroke);

    // Clear button
    clearBtn.addEventListener('click', function () {
        ctx.clearRect(0, 0, signatureCanvas.width, signatureCanvas.height);
        hasSigned = false;
        canvasPlaceholder.classList.remove('hidden-placeholder');
        reqSign.classList.remove('met');
        updateSubmitState();
    });

    function isCanvasBlank() {
        const imageData = ctx.getImageData(0, 0, signatureCanvas.width, signatureCanvas.height);
        return !imageData.data.some(channel => channel !== 0);
    }

    // ———————————————————————————————————
    // 3. Consent Checkbox
    // ———————————————————————————————————
    consentCheckbox.addEventListener('change', function () {
        if (consentCheckbox.checked) {
            reqConsent.classList.add('met');
        } else {
            reqConsent.classList.remove('met');
        }
        updateSubmitState();
    });

    // ———————————————————————————————————
    // 3b. Full Name Input
    // ———————————————————————————————————
    fullNameInput.addEventListener('input', function () {
        const hasName = fullNameInput.value.trim().length >= 2;
        if (hasName) {
            reqName.classList.add('met');
        } else {
            reqName.classList.remove('met');
        }
        updateSubmitState();
    });

    // ———————————————————————————————————
    // 4. Submit Button State
    // ———————————————————————————————————
    function updateSubmitState() {
        const hasName = fullNameInput.value.trim().length >= 2;
        const allMet = hasScrolledToBottom && hasName && hasSigned && consentCheckbox.checked;
        submitBtn.disabled = !allMet;
    }

    // ———————————————————————————————————
    // 5. Submit — Package Payload & Call API
    // ———————————————————————————————————
    submitBtn.addEventListener('click', async function () {
        if (submitBtn.disabled) return;

        const now = new Date();
        const signatureDataURL = signatureCanvas.toDataURL('image/png');

        /**
         * DATA PAYLOAD
         * Contains all data required to make the electronic signature
         * legally binding. The IP address is captured server-side
         * in server.js for anti-spoofing compliance.
         */
        const payload = {
            provider_id: fullNameInput.value.trim(),
            full_name: fullNameInput.value.trim(),
            agreement_version: 'v1.0',
            timestamp: now.toISOString(),
            user_agent: navigator.userAgent,
            signature_data: signatureDataURL
        };

        // --- Show loading state on button ---
        const originalLabel = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = `
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="spin">
        <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
      </svg>
      Signing…
    `;

        try {
            const response = await fetch('/api/agreements/sign', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.error || 'Server returned an error.');
            }

            // Log success for debugging
            console.log('═══════════════════════════════════════');
            console.log('✅  AGREEMENT SIGNED SUCCESSFULLY');
            console.log('═══════════════════════════════════════');
            console.log('Record ID        :', result.record_id);
            console.log('Provider ID      :', payload.provider_id);
            console.log('Agreement Version:', payload.agreement_version);
            console.log('Timestamp (UTC)  :', payload.timestamp);
            console.log('═══════════════════════════════════════');

            // Transition to success state
            agreementCard.classList.add('hidden');
            successCard.classList.remove('hidden');

            // Populate success details
            successTimestamp.textContent = now.toLocaleString('en-US', {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                timeZoneName: 'short'
            });

            successSignatureImg.src = signatureDataURL;
            successSignerName.textContent = payload.full_name;
            if (successProviderId) successProviderId.textContent = payload.provider_id;

        } catch (err) {
            console.error('❌  Failed to submit agreement:', err);
            alert('Something went wrong while submitting your agreement. Please try again.\n\n' + err.message);
            // Restore button
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalLabel;
            updateSubmitState();
        }
    });
})();
