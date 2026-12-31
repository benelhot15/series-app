# הפרק הבא

אפליקציית ווב אישית למעקב אחר סדרות. קבצים סטטיים בלבד, בלי שלב בנייה.

- `names.js` שמות סדרות בעברית לחיפוש.
- `logic.js` כללי המעקב, `api.js` הגישה ל-TVmaze, `store.js` שמירה במכשיר, `app.js` המסכים.
- `avatars/` ציורי הפרופיל שצוירו לאפליקציה.
- `friends.js` חברים: הזמנה, אישור ושיתוף הרשימה (השרת שומר אותה ב-`server/src/circle.js`).
- `services.js` שירותי הצפייה והז׳אנרים שבשורות ההמלצה.
- `tmdb.js` סרטים, המלצות ושירותי צפייה, דרך השרת. המפתח שמור רק ב-Cloudflare, בסוד `TMDB_KEY`.
- `push.js` התראות במכשיר, `server/` השרת ששולח אותן, `config.js` הכתובת שלו.
- בדיקות: `npm test`
- הסימונים נשמרים רק בדפדפן של המכשיר.

הסרטים, ההמלצות והתקצירים בעברית מאת [TMDB](https://www.themoviedb.org), ושירותי הצפייה מאת JustWatch. This product uses the TMDB API but is not endorsed or certified by TMDB.

הסדרות והפרקים מאת [TVmaze](https://www.tvmaze.com), ברישיון CC BY-SA. הגופן Heebo ברישיון OFL.
