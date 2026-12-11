# My Spelling Practice

## اجرا روی کامپیوتر
در پوشه‌ی پروژه: `python3 -m http.server 8000` و بعد باز کردن http://localhost:8000
(بدون همگام‌سازی هم کار می‌کند؛ داده‌ها روی همان دستگاه ذخیره می‌شوند.)

## فعال‌کردن ورود Google و همگام‌سازی (رایگان)
1. در console.firebase.google.com یک پروژه بساز (پلن Spark، بدون کارت بانکی).
2. Authentication > Sign-in method > Google را فعال کن.
3. Firestore Database را بساز و محتوای `firestore.rules` را در Rules بگذار.
4. Project settings > Add app > Web: مقدار `firebaseConfig` را کپی کن و در `index.html` به جای `FIREBASE_CONFIG = null` بگذار.
5. Authentication > Settings > Authorized domains: دامنه‌ی هاستینگ (مثلاً `username.github.io`) را اضافه کن.

## انتشار رایگان
پوشه را روی GitHub Pages یا Cloudflare Pages بگذار (HTTPS لازم است).

## نصب روی گوشی
- iPhone: Safari > Share > Add to Home Screen
- Android: Chrome > Install app
