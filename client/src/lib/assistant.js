/** يفتح "مساعد فزعة" من أي مكان — مع رسالة جاهزة اختياريًا: openAssistant('المكيف ما يبرد') */
export const openAssistant = (message = '') => window.dispatchEvent(new CustomEvent('fazaa:assistant', { detail: { message } }));
