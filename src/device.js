// Geräteerkennung: Touch, Handy, iOS.
const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

export const IS_TOUCH = 'ontouchstart' in window || (navigator.maxTouchPoints > 0 && coarse);
export const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// Handy = Touch und kleiner Bildschirm (z. B. iPhone 13 mini: 375 × 812)
export const IS_PHONE = IS_TOUCH && Math.min(window.screen.width, window.screen.height) < 600;
// Weniger Details für schwächere Geräte und kleine Bildschirme
export const LOW_DETAIL = IS_PHONE;
export const IS_STANDALONE = window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
