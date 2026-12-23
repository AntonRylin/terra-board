// Paddle's client-side tokens (Paddle → Developer tools → Authentication → Client-side tokens).
// They are public: Paddle.js sends them from the visitor's browser. Never an API key here
// (tests/site-plans.test.mjs refuses anything but live_… and test_…). Empty: no checkout opens.
export const PADDLE_TOKENS = {
  production: 'live_41a7fd8fe2accc2f0bea2e33e85',
  sandbox: 'test_f11a1afbe2ad70ad4854347abe0',
};
