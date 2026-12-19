// Paddle's client-side tokens (Paddle → Developer tools → Authentication → Client-side tokens).
// They are public: Paddle.js sends them from the visitor's browser. Never an API key here
// (tests/site-plans.test.mjs refuses anything but live_… and test_…). Empty: no checkout opens.
export const PADDLE_TOKENS = {
  production: '',
  sandbox: '',
};
