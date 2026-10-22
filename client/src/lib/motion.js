import { useRef } from 'react';

/**
 * صنف حركة دخول الصفحة: يُطبق فقط عند الانتقال لصفحة أخرى (تغيّر key)، وليس عند أول فتح للموقع
 * (المقدمة تتولى أول ظهور) — حتى لا تتراكب حركتان فوق بعض.
 */
export function useEnterClass(key) {
  const last = useRef(key);
  const moved = useRef(false);
  if (last.current !== key) {
    moved.current = true;
    last.current = key;
  }
  return moved.current ? 'route-enter' : '';
}
