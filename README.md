<div align="center" dir="rtl">

<img src="icon.svg" width="84" alt="הלוגו של נקודה">

# נקודה

**מעלים דף. מקבלים אותו מנוקד, באותו עיצוב בדיוק.**

[לאתר](https://nekuda-gamma.vercel.app) · [English](README.en.md) · [איך זה בנוי](docs/ARCHITECTURE.md) · [דיווח על תקלה](https://github.com/yonidev0101/nekuda/issues)

</div>

<img src="docs/images/before-after.png" alt="דף עבודה לפני הניקוד ואחריו: הצבעים, הכותרות והפריסה נשארו כמו במקור">

<div dir="rtl">

נקודה היא כלי חינמי לניקוד מסמכים בעברית, שנבנה בעיקר למורים שמכינים דפי עבודה. בלי הרשמה ובלי התקנה.

## מה אפשר לעשות

- **לנקד** קובצי PDF ו-Word, תמונות, סריקות וטקסט מודבק
- **להסיר ניקוד** מאותם סוגי קבצים
- **לבדוק ולתקן:** מילים שכדאי לבדוק מסומנות, ולחיצה עליהן מציגה חלופות
- **לשמור תיקונים** במילון אישי, למשל לשמות
- **לצלם דף בטלפון,** לחתוך, לנקד ולשתף

## מילים חשודות מסומנות

הניקוד אוטומטי ועלול לטעות. למשל, "ענו על השאלות" קיבל כאן עָנוּ במקום עֲנוּ. המילה מסומנת, והחלופה הנכונה במרחק לחיצה.

<img src="docs/images/review.png" alt="מסך הבדיקה: המילה ענו מסומנת בדף, ולידה חלון עם חלופות ניקוד">

גם מילים שלא סומנו יכולות להיות שגויות, אז כדאי לקרוא את הדף לפני שמחלקים אותו.

## גם בטלפון

<img src="docs/images/phone.png" alt="שלושה מסכים בטלפון: הבית, בדיקת מילה והדף המוכן">

## פרטיות

| מה | לאן הוא הולך |
|---|---|
| הקובץ | מעובד בדפדפן |
| הטקסט | נשלח לניקוד ב-Dicta |
| תמונה של דף סרוק | נשלחת ל-Google Cloud Vision לזיהוי הטקסט |

השרת של נקודה לא שומר את התוכן. הפירוט המלא ב[עמוד הפרטיות](https://nekuda-gamma.vercel.app/privacy).

## להריץ אצלכם

צריך [Node.js](https://nodejs.org) וחשבון Vercel.

</div>

```bash
git clone https://github.com/yonidev0101/nekuda.git
cd nekuda
npx vercel dev
```

<div dir="rtl">

האתר ייפתח בכתובת http://localhost:3000. המפתחות לזיהוי סריקות ולנתוני שימוש הם רשות, והם מפורטים ב[README באנגלית](README.en.md#optional-settings).

## רישיון וקרדיט

הקוד פתוח ברישיון [AGPL-3.0](LICENSE): מותר להשתמש ולשנות, ומי שמפעיל לאחרים גרסה ששינה צריך לפתוח גם את הקוד שלה. השמות נקודה, YoniDev ו-STARTOP והלוגואים לא נכללים ברישיון.

נבנה בעזרת [Dicta](https://nakdan.dicta.org.il), [PyMuPDF](https://github.com/pymupdf/PyMuPDF), [Pyodide](https://pyodide.org) ו-[Tesseract.js](https://github.com/naptha/tesseract.js). נקודה היא פרויקט עצמאי ואינה מופעלת על ידם.

</div>

<div align="center">
<br>
<a href="https://yonidev.dev"><picture><source media="(prefers-color-scheme: dark)" srcset="brand/yonidev-light.svg"><img src="brand/yonidev.svg" height="26" alt="YoniDev"></picture></a>
<br>
<sub>by</sub> <picture><source media="(prefers-color-scheme: dark)" srcset="brand/startop-light.svg"><img src="brand/startop.svg" height="14" alt="STARTOP"></picture>
</div>
