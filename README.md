<div align="center">

<img src="docs/logo.png" width="110" alt="Vice Shift logo">

# Vice Shift

**شغّل GTA VI من الهارد العادي، وانقل الملفات التقيلة بس للـ SSD**<br>
**Keep GTA VI on a hard drive and move only the heavy files to an SSD**

[![Release](https://img.shields.io/github/v/release/TechnoAfandi/Vice-Shift?style=for-the-badge&color=ff6ec7)](https://github.com/TechnoAfandi/Vice-Shift/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/TechnoAfandi/Vice-Shift/total?style=for-the-badge&color=ff9a3c)](https://github.com/TechnoAfandi/Vice-Shift/releases)
[![Platform](https://img.shields.io/badge/Windows-10%20%7C%2011-0ea5e9?style=for-the-badge&logo=windows)](#)
[![License](https://img.shields.io/github/license/TechnoAfandi/Vice-Shift?style=for-the-badge&color=22c55e)](LICENSE)

[**⬇️ تحميل / Download**](https://github.com/TechnoAfandi/Vice-Shift/releases/latest) · [العربية](#العربية) · [English](#english)

<img src="docs/screenshot.png" alt="Vice Shift" width="860">

</div>

---

<div dir="rtl">

## العربية

اللعبة بتهنّج على الهارد العادي وقت تحميل التضاريس والخامات. **Vice Shift** ينقل الملفات المسؤولة عن التهنيج فقط إلى قرص SSD، ويربطها بمكانها الأصلي، وباقي اللعبة يفضل على الهارد. تحتاج حوالي **80 جيجا** فاضية على الـ SSD بدل اللعبة كلها.

### 🧭 الخطوات

1. **اللعبة:** اختر مجلد اللعبة، والبرنامج يتأكد إن الملفات موجودة.
2. **الملفات:** مجلدات `data\ttdb` الـ 11 دائمًا. أما `packs.rpf` و`levels.rpf` ومجلدات `pack` فاختيارية.
3. **قرص SSD:** اختر القرص، ويلزمه 80 جيجا فاضية أو أكثر لو أضفت ملفات اختيارية.
4. **الذاكرة:** يتأكد من وجود 16 جيجا ذاكرة افتراضية على القرصين، ويعرض ضبطها. التغيير يشتغل بعد إعادة التشغيل.
5. **النقل:** ينسخ الملفات، ويقارن الـ checksum، ثم يربطها. أنت تختار:
   - تحتفظ بالأصل على الهارد كنسخة احتياطية (`terrain` يصبح `terrain.bak`)، فيكون التراجع سريعًا.
   - أو تحذف الأصل بعد التأكد من كل نسخة، لتوفير المساحة.

**للتراجع:** اختر نفس مجلد اللعبة، ومن **الموجود الآن على SSD** اضغط **أعده** بجوار أي خيار، أو **أعد كل شيء إلى مكانه**.

### 📥 التحميل

1. حمّل **`ViceShift-x.x.x.exe`** من صفحة [**الإصدارات (Releases)**](https://github.com/TechnoAfandi/Vice-Shift/releases/latest) وشغّله.
2. يطلب صلاحيات المسؤول فقط للخطوات التي تحتاجها: ربط ملفات `.rpf` أو تغيير الذاكرة الافتراضية.

> [!NOTE]
> البرنامج غير موقّع رقميًا، فممكن تظهر لك رسالة Windows SmartScreen. اضغط **More info** ثم **Run anyway**.

</div>

---

## English

GTA VI freezes on a hard drive while it streams terrain and textures. **Vice Shift** moves only the files that cause those freezes to an SSD and links them back, so the rest of the game stays on the hard drive. You need about **80 GB** free on the SSD instead of room for the whole game.

### 🧭 Steps

1. **Game**: choose the game folder. The tool checks that the files are there.
2. **Files**: the 11 `data\ttdb` folders are always included. `packs.rpf`, `levels.rpf` and the `pack` folders are optional.
3. **SSD**: choose a drive. It needs 80 GB free, or more if you add optional files.
4. **Memory**: checks for 16 GB of virtual memory on both disks and offers to set it. Takes effect after a restart.
5. **Move**: copies, compares checksums, then links. You choose what happens to the originals:
   - keep them on the hard drive as backups (`terrain` becomes `terrain.bak`), which makes undo quick;
   - or delete them after each copy is checked, which frees the space.

**To undo**, choose the same game folder again. Under **On the SSD now**, select **Move back** next to one option, or **Move everything back**.

The buttons at the top switch between English and Arabic and turn animations on or off. Ctrl and + or − changes the size of the interface.

### 📥 Download

1. Download **`ViceShift-x.x.x.exe`** from the [**Releases**](https://github.com/TechnoAfandi/Vice-Shift/releases/latest) page and run it. It takes a few seconds to open.
2. It asks for administrator rights only if a step needs them: linking `.rpf` files or changing virtual memory.

> [!NOTE]
> The app isn't code-signed, so Windows SmartScreen may warn you. Click **More info**, then **Run anyway**.

### 🛠️ Build from source

```powershell
npm install
npm start
npm test
npm run dist
```

File lists and limits are in `guide.json`. All text is in `renderer/locales.js`. The icon source is `icon/icon.svg`; run `npx electron icon/make.js` after changing it.

### 🙏 Credits

- Method: [u/AK47-u](https://www.reddit.com/user/AK47-u/) on Reddit
- `packs.rpf` tip: u/EntertainerReal2796
- `levels.rpf` result: u/PuzzleheadedBat6853
- GUI: [Techno Afandi](https://technoafandi.com/)

The icon and artwork were drawn for this app. Vice Shift is a fan-made tool, not affiliated with or endorsed by Rockstar Games or Take-Two Interactive.

---

<div align="center">

Made by **[Techno Afandi](https://technoafandi.com/)** · [All projects](https://github.technoafandi.com/) · MIT License

</div>
