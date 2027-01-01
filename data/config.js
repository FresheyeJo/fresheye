/* Fresheye starting content: site settings and every text on the page. After setup this is edited from the admin page. */
/* Each text has an English (en) and Arabic (ar) version. Words in {curly brackets} are filled in by the site: keep them as they are. */
(function (root) {
  root.FRESHEYE_DEFAULTS = {
    /* Name, tagline and logo files */
    brand: {
      name: { en: "Fresheye", ar: "فرش آي" },
      fullName: { en: "Fresheye Entertainment Center", ar: "مركز فرش آي للترفيه" },
      tagline: { en: "One-of-a-kind games. Only at Fresheye.", ar: "ألعاب ما إلها مثيل… بس في فرش آي" },
      taglineAlternates: [
        { en: "Step inside the game.", ar: "ادخل جوّا اللعبة" },
        { en: "Your next level is waiting.", ar: "المستوى الجاي بستنّاك" }
      ],
      logo: "images/brand/logo-full-dark.svg",
      icon: "images/brand/icon-dark.svg",
      favicon: "favicon.svg",
      ogImage: "images/brand/og-image.jpg"
    },

    /* Phone, WhatsApp, Instagram, TikTok, Facebook and address.
       facebook is the whole link to the Facebook page (Facebook names can't have "_"), empty = no Facebook button. */
    contact: {
      phoneDisplay: "079 907 0409",
      phone: "+962799070409",
      whatsapp: "962799070409",
      instagram: "fresheye_jo",
      tiktok: "fresheye_jo",
      facebook: "",
      address: { en: "Abdali, The Boulevard, Amman, Jordan", ar: "العبدلي، البوليفارد، عمّان، الأردن" },
      mapsUrl: "https://www.google.com/maps/place/FRESH+EYE+%7C+%D9%81%D8%B1%D8%B4+%D8%A7%D9%93%D9%8A%E2%80%AD/@31.9642498,35.9038856,17z/data=!3m1!4b1!4m6!3m5!1s0x151ca071a3196035:0xe4f5fa013377cb0a!8m2!3d31.9642498!4d35.9064605!16s%2Fg%2F11hcfp7fb1",
      googleReviewsUrl: "https://www.google.com/maps/place/FRESH+EYE+%7C+%D9%81%D8%B1%D8%B4+%D8%A7%D9%93%D9%8A%E2%80%AD/@31.9642498,35.9038856,17z/data=!3m1!4b1!4m6!3m5!1s0x151ca071a3196035:0xe4f5fa013377cb0a!8m2!3d31.9642498!4d35.9064605!16s%2Fg%2F11hcfp7fb1"
    },

    /* What Google and link previews show (title up to 70 letters, description up to 160) */
    seo: {
      title: {
        en: "Fresheye Amman | VR, Laser Tag & Birthday Parties in Abdali",
        ar: "فرش آي عمّان | ألعاب VR وليزر تاغ وحفلات أعياد ميلاد في العبدلي"
      },
      description: {
        en: "One-of-a-kind VR games, Laser Tag, Hyper Game and arcade at The Boulevard, Abdali, Amman. Safe for kids, free parking and birthday parties.",
        ar: "ألعاب VR وليزر تاغ وهايبر جيم وأركيد فريدة من نوعها في البوليفارد، العبدلي، عمّان. مكان آمن للأطفال، ومواقف مجانية، وحفلات أعياد ميلاد."
      }
    },

    /* Thin bar at the very top of the page. Switch "on" to true to show it. */
    announcement: { on: false, text: { en: "", ar: "" }, link: "" },

    /* Every small text on the site */
    texts: {
      "a11y.skip": { en: "Skip to content", ar: "انتقل إلى المحتوى" },
      "a11y.menu": { en: "Menu", ar: "القائمة" },
      "a11y.close": { en: "Close", ar: "إغلاق" },
      "a11y.prev": { en: "Previous", ar: "السابق" },
      "a11y.next": { en: "Next", ar: "التالي" },
      "a11y.whatsapp": { en: "Chat with us on WhatsApp", ar: "راسلنا على واتساب" },
      "a11y.langToggle": { en: "Change language", ar: "تغيير اللغة" },
      "a11y.stars": { en: "{n} out of 5 stars", ar: "{n} من 5 نجوم" },

      "lang.switchTo": { en: "عربي", ar: "English" },
      "loading": { en: "Loading…", ar: "جارٍ التحميل…" },

      "nav.games": { en: "Games", ar: "الألعاب" },
      "nav.parties": { en: "Birthdays", ar: "أعياد الميلاد" },
      "nav.hours": { en: "Hours", ar: "أوقات الدوام" },
      "nav.reviews": { en: "Reviews", ar: "التقييمات" },
      "nav.faq": { en: "FAQ", ar: "الأسئلة الشائعة" },
      "nav.contact": { en: "Contact", ar: "تواصل معنا" },

      "header.book": { en: "Book now", ar: "احجز هلّأ" },
      "announce.close": { en: "Close announcement", ar: "إغلاق الإعلان" },

      "hero.kicker": { en: "Only at Fresheye", ar: "بس في فرش آي" },
      "hero.scrollHint": { en: "Scroll to play", ar: "مرّر وابدأ اللعب" },
      "hero.level": { en: "Level {n} of {total}", ar: "المستوى {n} من {total}" },
      "hero.jump": { en: "Go to level {n}: {name}", ar: "انتقل إلى المستوى {n}: {name}" },
      "hero.book": { en: "Book", ar: "احجز" },
      "hero.details": { en: "Details", ar: "التفاصيل" },
      "hero.skip": { en: "Skip intro", ar: "تخطّي المقدمة" },
      "hero.finalKicker": { en: "Final level", ar: "المستوى الأخير" },
      "hero.prev": { en: "Previous game", ar: "اللعبة السابقة" },
      "hero.next": { en: "Next game", ar: "اللعبة التالية" },
      "hero.allGames": { en: "View all games", ar: "شوف كل الألعاب" },

      "cat.vr": { en: "VR", ar: "ألعاب VR" },
      "cat.laser-tag": { en: "Laser Tag", ar: "ليزر تاغ" },
      "cat.interactive": { en: "Interactive", ar: "ألعاب تفاعلية" },
      "cat.arcade": { en: "Arcade", ar: "ألعاب الأركيد" },

      "badge.new": { en: "New", ar: "جديدة" },
      "badge.popular": { en: "Most popular", ar: "الأكثر طلبًا" },
      "badge.closed": { en: "Temporarily closed", ar: "مغلقة مؤقتًا" },
      "badge.soon": { en: "Coming soon", ar: "قريبًا" },

      "price.ask": { en: "Ask us", ar: "اسألنا" },
      "price.currency": { en: "JOD", ar: "د.أ" },
      "price.range": { en: "{min}–{max}", ar: "{min}–{max}" },
      "price.from": { en: "From {price}", ar: "ابتداءً من {price}" },
      "price.perPerson": { en: "per person", ar: "للشخص" },

      "game.book": { en: "Book on WhatsApp", ar: "احجز على واتساب" },
      "game.share": { en: "Share", ar: "شارك" },
      "game.close": { en: "Close", ar: "إغلاق" },
      "game.photo": { en: "Photo {n} of {total}", ar: "صورة {n} من {total}" },
      "game.video": { en: "Video", ar: "فيديو" },
      "game.unavailable": { en: "This game isn't available right now.", ar: "هذه اللعبة غير متاحة حاليًا." },

      /* The "All games" page (fresheyejo.com/games) */
      "allgames.title": { en: "All games", ar: "كل الألعاب" },
      "allgames.subtitle": { en: "Every game at Fresheye, with photos, prices and how to book.", ar: "كل ألعاب فرش آي، مع الصور والأسعار وطريقة الحجز." },
      "allgames.home": { en: "Home", ar: "الرئيسية" },
      "allgames.filter": { en: "Show games by type", ar: "اعرض الألعاب حسب النوع" },
      "allgames.all": { en: "All", ar: "الكل" },
      "allgames.count": { en: "Showing {n} of {total} games", ar: "الألعاب المعروضة: {n} من {total}" },
      "allgames.photos": { en: "See all {n} photos", ar: "شوف كل الصور ({n})" },
      "allgames.empty": { en: "New games are on the way. Ask us on WhatsApp.", ar: "ألعاب جديدة في الطريق. اسألنا على واتساب." },

      "toast.copied": { en: "Link copied", ar: "تم نسخ الرابط" },
      "toast.copyFailed": { en: "Couldn't copy the link", ar: "تعذّر نسخ الرابط" },

      "party.title": { en: "Birthday parties", ar: "حفلات أعياد الميلاد" },
      "party.subtitle": {
        en: "Laser Tag, VR and more in one party they'll never forget. Pick a package and leave the games to us.",
        ar: "ليزر تاغ وألعاب VR وغيرها، كلها بحفلة وحدة ما بتنتسى. اختار الباقة وخلّي الباقي علينا."
      },
      "party.perPerson": { en: "per person", ar: "للشخص" },
      "party.includes": { en: "Includes", ar: "تشمل" },
      "party.choose": { en: "Choose this package", ar: "اختار هاي الباقة" },
      "party.poster": { en: "See the poster", ar: "شوف البوستر" },
      "party.extrasTitle": { en: "Extras", ar: "إضافات" },
      "party.rulesTitle": { en: "Good to know", ar: "معلومات مهمة" },

      "planner.title": { en: "Plan your party", ar: "خطّط لحفلتك" },
      "planner.subtitle": {
        en: "Pick a package, add extras and see your estimated total. Then send it to us on WhatsApp.",
        ar: "اختار الباقة والإضافات وشوف التكلفة التقريبية، وبعدها ابعتلنا إياها على واتساب."
      },
      "planner.package": { en: "Package", ar: "الباقة" },
      "planner.kids": { en: "Number of kids", ar: "عدد الأطفال" },
      "planner.extras": { en: "Extras", ar: "الإضافات" },
      "planner.date": { en: "Date", ar: "التاريخ" },
      "planner.time": { en: "Start time", ar: "وقت البدء" },
      "planner.total": { en: "Estimated total", ar: "المجموع التقريبي" },
      "planner.note": {
        en: "This is an estimate. We'll confirm everything with you on WhatsApp. Nothing is saved on this site.",
        ar: "هذا سعر تقريبي، وسنؤكد معك كل التفاصيل على واتساب. لا نحفظ أي معلومات على هذا الموقع."
      },
      "planner.send": { en: "Send on WhatsApp", ar: "ابعت على واتساب" },
      "planner.endBy": {
        en: "Parties last up to {hours} hours and must end by {time}.",
        ar: "عدد ساعات الحفلة {hours} كحد أقصى، ويجب أن تنتهي بحلول الساعة {time}."
      },
      "planner.noPrices": { en: "Message us on WhatsApp for prices.", ar: "راسلنا على واتساب لتعرف الأسعار." },
      /* Extra key (not in the contract list): used for {extras} in the WhatsApp message when no extra is picked */
      "planner.none": { en: "None", ar: "بدون" },
      "planner.pickDate": { en: "Please choose a date first.", ar: "يُرجى اختيار التاريخ أولًا." },
      "planner.closedDay": { en: "We're closed on this day. Please choose another date.", ar: "المركز مغلق في هذا اليوم. يُرجى اختيار تاريخ آخر." },
      "planner.kidsMinus": { en: "Fewer kids", ar: "إنقاص عدد الأطفال" },
      "planner.kidsPlus": { en: "More kids", ar: "زيادة عدد الأطفال" },
      "reviews.photo": { en: "Photo from {name}", ar: "صورة من {name}" },
      "reviews.guest": { en: "Guest", ar: "زائر" },
      "form.starsNeeded": { en: "Please choose a star rating.", ar: "يُرجى اختيار عدد النجوم." },
      "form.textNeeded": { en: "Please write a few words about your visit.", ar: "يُرجى كتابة بضع كلمات عن زيارتك." },
      "form.contactFound": { en: "Please remove phone numbers and email addresses before sending.", ar: "يُرجى حذف أرقام الهواتف وعناوين البريد الإلكتروني قبل الإرسال." },
      "form.check": { en: "Please complete the quick check below.", ar: "يُرجى إكمال التحقق السريع أدناه." },
      "form.photoError": { en: "This photo couldn't be used. Please try another one.", ar: "تعذّر استخدام هذه الصورة. يُرجى تجربة صورة أخرى." },
      "form.offline": { en: "Reviews can only be sent from the live website.", ar: "يمكن إرسال التقييمات من الموقع المباشر فقط." },
      "a11y.hero": { en: "Game showcase", ar: "عرض الألعاب" },
      "a11y.heroRole": { en: "scroll showcase", ar: "عرض بالتمرير" },
      "a11y.slide": { en: "slide", ar: "شريحة" },
      "a11y.trust": { en: "Why Fresheye", ar: "لماذا فرش آي" },
      "a11y.mainNav": { en: "Main", ar: "القائمة الرئيسية" },
      "a11y.footerNav": { en: "Footer", ar: "روابط الموقع" },
      "planner.dateRange": { en: "Please choose a date from today up to one year ahead.", ar: "يُرجى اختيار تاريخ بين اليوم وسنة من الآن." },
      "planner.noTimes": { en: "There are no party times on this day (parties must end by {time}). Please choose another date.", ar: "لا توجد أوقات متاحة للحفلات في هذا اليوم (يجب أن تنتهي الحفلة بحلول الساعة {time}). يُرجى اختيار تاريخ آخر." },
      "planner.noTimesShort": { en: "No party times", ar: "لا توجد أوقات متاحة" },
      "form.photoTooBig": { en: "This photo is too big. Please try a smaller one.", ar: "الصورة كبيرة جدًا. يُرجى تجربة صورة أصغر." },
      "form.checkFailed": { en: "The security check didn't pass. Please try again.", ar: "لم ينجح التحقق الأمني. يُرجى المحاولة مرة أخرى." },
      "form.closed": { en: "Reviews can't be sent right now. Please try again later.", ar: "لا يمكن إرسال التقييمات حاليًا. يُرجى المحاولة لاحقًا." },
      "share.link": { en: "Link to this game", ar: "رابط هذه اللعبة" },
      "share.whatsapp": { en: "Share on WhatsApp", ar: "شارك على واتساب" },
      "game.fullscreen": { en: "View full screen", ar: "عرض بملء الشاشة" },
      "game.prices": { en: "Prices", ar: "الأسعار" },
      "game.noMedia": { en: "Photos coming soon", ar: "الصور قريبًا" },
      "party.poster.title": { en: "Birthday party poster", ar: "بوستر حفلات أعياد الميلاد" },
      "party.galleryTitle": { en: "From our past parties", ar: "من حفلاتنا السابقة" },
      "party.galleryPhoto": { en: "Party photo {n} of {total}", ar: "صورة الحفلة {n} من {total}" },
      "hero.levels": { en: "Levels", ar: "المستويات" },
      "a11y.breadcrumb": { en: "You are here", ar: "أنت هنا" },

      "extra.perParty": { en: "per party", ar: "للحفلة" },
      "extra.perKid": { en: "per kid", ar: "للطفل" },

      "hours.title": { en: "Opening hours", ar: "أوقات الدوام" },
      "hours.today": { en: "Today", ar: "اليوم" },
      "hours.closed": { en: "Closed", ar: "مغلق" },
      "hours.midnight": { en: "Midnight", ar: "منتصف الليل" },
      "hours.special": { en: "Special hours", ar: "أوقات خاصة" },
      "hours.weekly": { en: "Weekly hours", ar: "الدوام الأسبوعي" },

      "status.open": { en: "Open now", ar: "مفتوح الآن" },
      "status.closed": { en: "Closed now", ar: "مغلق الآن" },
      "status.opensAt": { en: "Opens at {time}", ar: "يفتح الساعة {time}" },
      "status.opensDay": { en: "Opens {day} at {time}", ar: "يفتح يوم {day} الساعة {time}" },
      "status.closesAt": { en: "Closes at {time}", ar: "يغلق عند {time}" },

      "day.sun": { en: "Sunday", ar: "الأحد" },
      "day.mon": { en: "Monday", ar: "الاثنين" },
      "day.tue": { en: "Tuesday", ar: "الثلاثاء" },
      "day.wed": { en: "Wednesday", ar: "الأربعاء" },
      "day.thu": { en: "Thursday", ar: "الخميس" },
      "day.fri": { en: "Friday", ar: "الجمعة" },
      "day.sat": { en: "Saturday", ar: "السبت" },

      "visit.title": { en: "Visit us", ar: "زورونا" },
      "visit.directions": { en: "Get directions", ar: "دلّني عالطريق" },
      "visit.parking": { en: "Free parking", ar: "مواقف سيارات مجانية" },

      "reviews.title": { en: "What players say", ar: "شو بيحكوا عنّا" },
      "reviews.subtitle": { en: "Real reviews from our visitors.", ar: "تقييمات حقيقية من زوارنا." },
      "reviews.average": { en: "{avg} out of 5 · {count} reviews", ar: "{avg} من 5 · عدد التقييمات {count}" },
      "reviews.more": { en: "Show more", ar: "عرض المزيد" },
      "reviews.write": { en: "Write a review", ar: "اكتب تقييمك" },
      "reviews.empty": {
        en: "No reviews yet. Be the first to share your experience!",
        ar: "لا توجد تقييمات بعد. كن أول من يشاركنا تجربته!"
      },
      "reviews.google": { en: "See all reviews on Google", ar: "شوف كل التقييمات على جوجل" },
      "reviews.source.google": { en: "Google review", ar: "تقييم على جوجل" },
      "reviews.source.site": { en: "From our website", ar: "من موقعنا" },
      "reviews.source.instagram": { en: "From Instagram", ar: "من إنستغرام" },
      "reviews.shotAlt": { en: "Review screenshot {n}", ar: "لقطة تقييم {n}" },

      "form.title": { en: "Write a review", ar: "اكتب تقييمك" },
      "form.stars": { en: "Your rating", ar: "تقييمك" },
      "form.text": { en: "Your review", ar: "رأيك" },
      "form.textHint": { en: "Tell others what you played and how it felt.", ar: "احكيلنا شو لعبت وكيف كانت التجربة." },
      "form.name": { en: "First name (optional)", ar: "الاسم الأول (اختياري)" },
      "form.game": { en: "Which game? (optional)", ar: "أي لعبة؟ (اختياري)" },
      "form.gameNone": { en: "Fresheye in general", ar: "فرش آي بشكل عام" },
      "form.photo": { en: "Add a photo (optional)", ar: "أضف صورة (اختياري)" },
      "form.photoHint": {
        en: "One photo. We check every photo before it goes online.",
        ar: "صورة واحدة. نراجع كل صورة قبل نشرها."
      },
      "form.noContact": {
        en: "Please don't write phone numbers, emails or links.",
        ar: "يُرجى عدم كتابة أرقام هواتف أو بريد إلكتروني أو روابط."
      },
      "form.submit": { en: "Send review", ar: "أرسل التقييم" },
      "form.sending": { en: "Sending…", ar: "جارٍ الإرسال…" },
      "form.thanks": {
        en: "Thank you! Your review will appear after we check it.",
        ar: "شكرًا إلك! رح يظهر تقييمك بعد ما نراجعه."
      },
      "form.error": { en: "Something went wrong. Please try again.", ar: "حدث خطأ ما. يُرجى المحاولة مرة أخرى." },
      "form.tooMany": {
        en: "Too many reviews were sent today. Please try again tomorrow.",
        ar: "تم إرسال عدد كبير من التقييمات اليوم. يُرجى المحاولة غدًا."
      },
      "form.cancel": { en: "Cancel", ar: "إلغاء" },
      "form.removePhoto": { en: "Remove photo", ar: "إزالة الصورة" },

      "book.title": { en: "How to book", ar: "كيف تحجز؟" },
      "book.subtitle": { en: "All it takes is a quick message on WhatsApp.", ar: "كل اللي بدك إياه رسالة سريعة على واتساب." },
      "faq.title": { en: "Frequently asked questions", ar: "الأسئلة الشائعة" },

      "contact.title": { en: "Get in touch", ar: "تواصل معنا" },
      "contact.whatsapp": { en: "WhatsApp", ar: "واتساب" },
      "contact.call": { en: "Call us", ar: "اتصل فينا" },
      "contact.instagram": { en: "Instagram", ar: "إنستغرام" },
      "contact.facebook": { en: "Facebook", ar: "فيسبوك" },
      "contact.tiktok": { en: "TikTok", ar: "تيك توك" },

      "footer.rights": { en: "© {year} Fresheye Entertainment Center", ar: "© {year} مركز فرش آي للترفيه" },
      "footer.hoursLink": { en: "Opening hours", ar: "أوقات الدوام" },
      "footer.follow": { en: "Follow us", ar: "تابعنا" },

      /* First message typed into WhatsApp. "\n" starts a new line. */
      "wa.general": { en: "Hi Fresheye! I have a question.", ar: "مرحبا فرش آي! عندي سؤال." },
      "wa.game": { en: "Hi Fresheye! I'd like to book {game}.", ar: "مرحبا فرش آي! بدي أحجز {game}." },
      "wa.party": {
        en: "Hi Fresheye! I'd like to book a birthday party.\nPackage: {package}\nNumber of kids: {kids}\nExtras: {extras}\nDate: {date}\nTime: {time}\nEstimated total: {total}",
        ar: "مرحبا فرش آي! بدي أحجز حفلة عيد ميلاد.\nالباقة: {package}\nعدد الأطفال: {kids}\nالإضافات: {extras}\nالتاريخ: {date}\nالوقت: {time}\nالمجموع التقريبي: {total}"
      }
    },

    /* The row of short promises under the scroll hero */
    trust: [
      { icon: "shield", text: { en: "Safe for kids", ar: "آمن للأطفال" } },
      { icon: "parking", text: { en: "Free parking", ar: "مواقف مجانية" } },
      { icon: "star", text: { en: "Games you won't find anywhere else", ar: "ألعاب ما بتلاقيها بأي مكان ثاني" } },
      { icon: "cake", text: { en: "Birthday parties", ar: "حفلات أعياد ميلاد" } }
    ],

    /* Scroll hero: which games appear, in this order, then the final "Birthday parties" level */
    hero: {
      games: ["vr-simulator", "vr-roller-coaster", "vr-plank", "vr-racing", "vr-ring",
              "hyper-game", "flash-game", "laser-tag", "arcade"],
      final: {
        title: { en: "Epic birthday parties", ar: "أعياد ميلاد ولا أروع" },
        text: {
          en: "Laser Tag, VR and more, all in one party they'll be talking about for months.",
          ar: "ليزر تاغ وألعاب VR وغيرها… بحفلة وحدة رح يضلّوا يحكوا عنها لشهور."
        },
        button: { en: "Book now", ar: "احجز هلّأ" },
        image: null                              /* null = the main birthday photo (the first one in partyGallery) */
      }
    },

    /* Birthday party extras, rules and planner limits.
       In the rules and FAQ answers, {hours} = maxHours and {time} = latestEnd (filled in by the site). */
    party: {
      extras: [
        { id: "decorations", name: { en: "Balloons & birthday decorations", ar: "بالونات وزينة عيد الميلاد" }, price: 35, per: "party" },
        { id: "face-painting", name: { en: "Face painting", ar: "الرسم على الوجه" }, price: 2, per: "kid" }
      ],
      rules: [
        { en: "No extra cover charge.", ar: "لا توجد رسوم دخول إضافية." },
        { en: "Parties last up to {hours} hours.", ar: "عدد ساعات الحفلة {hours} كحد أقصى." },
        { en: "Decorations are welcome, but fireworks aren't allowed.", ar: "يُسمح بإحضار الزينة، ويُمنع استخدام الألعاب النارية." },
        { en: "We don't provide food, cake or drinks. You're welcome to bring your own.", ar: "لا نوفّر الطعام أو الكيك أو المشروبات، ويمكنكم إحضارها معكم." },
        { en: "An adult must supervise all children.", ar: "يجب أن يكون جميع الأطفال تحت إشراف شخص بالغ." },
        { en: "Parties must end by {time}.", ar: "يجب أن تنتهي الحفلة بحلول الساعة {time}." }
      ],
      poster: "images/party/birthday-poster.jpg",
      kids: { min: 1, max: 60, default: 10 },
      latestEnd: "18:00",
      maxHours: 2
    },

    /* Opening hours in Amman time. "24:00" means midnight at the end of that day. */
    hours: {
      weekly: {
        sun: [{ open: "14:00", close: "24:00" }],
        mon: [{ open: "14:00", close: "24:00" }],
        tue: [{ open: "14:00", close: "24:00" }],
        wed: [{ open: "14:00", close: "24:00" }],
        thu: [{ open: "14:00", close: "24:00" }],
        fri: [{ open: "14:00", close: "24:00" }],
        sat: [{ open: "12:00", close: "24:00" }]
      },
      special: []
    },

    /* Questions and answers. draft: true = the owner should check the answer. */
    faq: [
      {
        id: "location-parking",
        q: { en: "Where are you, and is there parking?", ar: "أين موقعكم، وهل تتوفر مواقف للسيارات؟" },
        a: {
          en: "We're at The Boulevard in Abdali, Amman, and there's free parking.",
          ar: "نحن في البوليفارد بمنطقة العبدلي في عمّان، وتتوفر مواقف سيارات مجانية."
        },
        draft: false
      },
      {
        id: "opening-hours",
        q: { en: "When are you open?", ar: "ما هي أوقات الدوام؟" },
        a: {
          en: "You'll find our opening hours for every day of the week in the Opening hours section on this page.",
          ar: "تجد أوقات الدوام لكل أيام الأسبوع في قسم «أوقات الدوام» في هذه الصفحة."
        },
        draft: false
      },
      {
        id: "safe-for-kids",
        q: { en: "Is it safe for kids?", ar: "هل المكان آمن للأطفال؟" },
        a: {
          en: "Yes. Fresheye is built to be safe for kids. Children should be supervised by an adult, and this is required at parties.",
          ar: "نعم، صُمّم فرش آي ليكون آمنًا للأطفال. ويجب أن يكون الأطفال تحت إشراف شخص بالغ، وهذا شرط أساسي في الحفلات."
        },
        draft: false
      },
      {
        id: "walk-in",
        q: { en: "Do I need to book, or can I walk in?", ar: "هل أحتاج إلى حجز مسبق، أم يمكنني الحضور مباشرة؟" },
        a: {
          en: "You're welcome to walk in during opening hours. For groups and parties, message us on WhatsApp to book.",
          ar: "يمكنك الحضور مباشرةً خلال أوقات الدوام دون حجز مسبق. أما للمجموعات والحفلات، فراسلنا على واتساب للحجز."
        },
        draft: true
      },
      {
        id: "book-party",
        q: { en: "How do I book a birthday party?", ar: "كيف أحجز حفلة عيد ميلاد؟" },
        a: {
          en: "Choose a package, then send us the date, time and number of kids on WhatsApp. The party planner on this page puts it all in one message for you.",
          ar: "اختر الباقة، ثم أرسل لنا التاريخ والوقت وعدد الأطفال على واتساب. ويجهّز لك مخطط الحفلة في هذه الصفحة كل التفاصيل في رسالة واحدة."
        },
        draft: false
      },
      {
        id: "food-cake",
        q: { en: "Can we bring food and cake?", ar: "هل يمكننا إحضار الطعام والكيك؟" },
        a: {
          en: "Yes. We don't provide food, cake or drinks, so you're welcome to bring your own. There's no cover charge.",
          ar: "نعم. لا نوفّر الطعام أو الكيك أو المشروبات، لذا يمكنكم إحضارها معكم، ولا توجد رسوم دخول إضافية."
        },
        draft: false
      },
      {
        id: "party-length",
        q: { en: "How long can a party last?", ar: "كم يمكن أن تستمر الحفلة؟" },
        a: {
          en: "Up to {hours} hours, and it must end by {time}.",
          ar: "عدد ساعات الحفلة {hours} كحد أقصى، ويجب أن تنتهي بحلول الساعة {time}."
        },
        draft: false
      },
      {
        id: "decorations",
        q: { en: "Can we decorate?", ar: "هل يمكننا تزيين المكان؟" },
        a: {
          en: "Yes, decorations are welcome, but fireworks aren't allowed. You can also order our balloons and birthday decorations: just pick them under Extras in the party planner.",
          ar: "نعم، الزينة مرحّب بها، لكن يُمنع استخدام الألعاب النارية. ويمكنكم أيضًا طلب البالونات وزينة عيد الميلاد من عندنا: ما عليكم سوى اختيارها من الإضافات في مخطط الحفلة."
        },
        draft: false
      },
      {
        id: "laser-tag-length",
        q: { en: "How long is a Laser Tag game?", ar: "كم مدة لعبة الليزر تاغ؟" },
        a: {
          en: "You can choose 15, 20, 30 or 60 minutes. Open Laser Tag in Our games to see the price of each option, or ask us on WhatsApp.",
          ar: "يمكنك اختيار 15 أو 20 أو 30 أو 60 دقيقة. افتح لعبة الليزر تاغ في قسم «ألعابنا» لتعرف سعر كل خيار، أو اسألنا على واتساب."
        },
        draft: false
      },
      {
        id: "unique-games",
        q: { en: "Are your games the same as other centers'?", ar: "هل ألعابكم مثل ألعاب المراكز الأخرى؟" },
        a: {
          en: "No. Our games are custom-made, so you'll only find them at Fresheye.",
          ar: "لا. ألعابنا مصمّمة ومصنوعة خصيصًا، ولن تجدها إلا في فرش آي."
        },
        draft: false
      },
      {
        id: "vr-limits",
        q: { en: "Is there an age or height limit for VR?", ar: "هل توجد قيود على العمر أو الطول لألعاب VR؟" },
        a: {
          en: "Some games have safety limits. Ask our team when you visit, or message us on WhatsApp before you come.",
          ar: "لبعض الألعاب شروط سلامة خاصة. اسأل فريقنا عند زيارتك، أو راسلنا على واتساب قبل قدومك."
        },
        draft: true
      },
      {
        id: "payment",
        q: { en: "How can I pay?", ar: "ما هي طرق الدفع المتاحة؟" },
        a: {
          en: "Message us on WhatsApp and we'll tell you the payment options.",
          ar: "راسلنا على واتساب وسنخبرك بطرق الدفع المتاحة."
        },
        draft: true
      }
    ],

    /* "How to book" steps */
    steps: [
      {
        id: "choose",
        title: { en: "Pick a game or a party", ar: "اختار لعبتك أو باقتك" },
        text: { en: "Browse the games or choose a birthday package.", ar: "تصفّح الألعاب أو اختر باقة عيد الميلاد." }
      },
      {
        id: "message",
        title: { en: "Message us on WhatsApp", ar: "راسلنا على واتساب" },
        text: {
          en: "Send the date, time and number of people. The buttons on this site type the message for you.",
          ar: "أرسل لنا التاريخ والوقت وعدد الأشخاص. أزرار الموقع تكتب لك الرسالة تلقائيًا."
        }
      },
      {
        id: "confirm",
        title: { en: "We confirm", ar: "بنأكّدلك الحجز" },
        text: { en: "Our team replies and confirms your booking.", ar: "يردّ عليك فريقنا ويؤكد حجزك." }
      },
      {
        id: "play",
        title: { en: "Come and play!", ar: "تعال والعب!" },
        text: {
          en: "Head to The Boulevard in Abdali and get ready for your next level.",
          ar: "توجّه إلى البوليفارد في العبدلي، واستعد لمستواك التالي."
        }
      }
    ],

    /* Photos and videos of past birthday parties, shown in the birthday section. The first one is the main photo:
       it shows big by default (and on the scroll hero's last level, unless another picture is chosen there). */
    partyGallery: {
      media: [
        { type: "image", src: "images/party/party-01.jpg", thumb: "images/party/party-01-sm.jpg", poster: null, w: 900, h: 1600, alt: null },
        { type: "image", src: "images/party/party-02.jpg", thumb: "images/party/party-02-sm.jpg", poster: null, w: 1600, h: 900, alt: null },
        { type: "image", src: "images/party/party-03.jpg", thumb: "images/party/party-03-sm.jpg", poster: null, w: 1200, h: 1600, alt: null },
        { type: "image", src: "images/party/party-04.jpg", thumb: "images/party/party-04-sm.jpg", poster: null, w: 1600, h: 900, alt: null },
        { type: "image", src: "images/party/party-05.jpg", thumb: "images/party/party-05-sm.jpg", poster: null, w: 1200, h: 1600, alt: null }
      ]
    },

    /* Switches */
    features: { hidePrices: false, reviewForm: true, showReviews: true },

    /* Screenshots of reviews (Google, Instagram, WhatsApp…), shown as review cards among the written reviews. Added from the admin page. */
    /* Screenshots of reviews (owner's Review.png, last name blurred; parents agreed to show the children) */
    reviewShots: {
      "images": [
        {
          "type": "image",
          "src": "images/reviews/review-01.jpg",
          "thumb": null,
          "poster": null,
          "w": 720,
          "h": 912,
          "alt": {
            "en": "Google review, 5 stars: “The best place for a birthday. The staff are very helpful and kind and care about every detail. I'd give more than 5 stars.”",
            "ar": "تقييم على Google بخمس نجوم: «احلى مكان لعيد الميلاد والموظفين كتير متعاونين ولطيفين بالتعامل وبيهتموا بادق التفاصيل»"
          }
        }
      ]
    }
  };
})(typeof window !== "undefined" ? window : globalThis);
