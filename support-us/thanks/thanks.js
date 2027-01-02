// After a gift: the fireworks. Stripe sends people here when they have paid (docs/roadmap.md).
import { burst, show } from '../fireworks.js?v=1';

const again = document.getElementById('again');
// Nothing flies with the system's reduced-motion setting, so there is nothing to ask for again.
const still = matchMedia('(prefers-reduced-motion: reduce)');
const offer = () => { again.hidden = still.matches; };
still.addEventListener('change', offer);
offer();
again.addEventListener('click', () => { burst(again, 1); show(); });
// A tab opened in the background waits until it is looked at.
if (document.visibilityState === 'visible') show();
else document.addEventListener('visibilitychange', show, { once: true });
