namespace ElDriving.Services;

// French and Arabic for what stands on and beside the road (Simulation.Roadside.cs): speed bumps, speed cameras and the
// gendarmerie's radar, toll plazas, grand taxis and carts.
internal static partial class LocalizationDrive
{
    private static readonly Template[] RoadsideTemplates =
    [
        T("You crossed the bump at {0} km/h: at that speed it throws the car and can break the suspension or make you lose control. Slow right down, to about 20 km/h, before you reach it.",
          "Vous avez franchi le dos-d'âne à {0} km/h : à cette vitesse il secoue la voiture, peut casser la suspension ou vous faire perdre le contrôle. Ralentissez franchement, vers 20 km/h, avant de l'atteindre.",
          "عبرت المطب بسرعة {0} كم/س: بهذه السرعة يقذف السيارة وقد يكسر نظام التعليق أو يفقدك السيطرة. خفف السرعة جيداً، إلى حوالي 20 كم/س، قبل الوصول إليه."),
        T("You crossed the bump at {0} km/h. The sign warns of it: brake before it, then cross at about 20 km/h, without braking on it.",
          "Vous avez franchi le dos-d'âne à {0} km/h. Le panneau l'annonce : freinez avant, puis passez-le vers 20 km/h, sans freiner dessus.",
          "عبرت المطب بسرعة {0} كم/س. العلامة تنبه إليه: فرمل قبله، ثم اعبره بحوالي 20 كم/س دون أن تفرمل فوقه."),
        T("The camera measured {0} km/h where the limit is {1} km/h. The fine comes by post, and the points with it.",
          "Le radar a mesuré {0} km/h là où la limite est de {1} km/h. L'amende arrive par la poste, et le retrait de points avec elle.",
          "سجل الرادار {0} كم/س حيث السرعة القصوى {1} كم/س. تصلك الغرامة عبر البريد، ومعها سحب النقط."),
        T("You were doing {0} km/h 25 m from the barrier. The limit steps down to the booths: slow down early, choose your lane, and arrive at walking pace.",
          "Vous rouliez à {0} km/h à 25 m de la barrière. La limite baisse par paliers jusqu'aux cabines : ralentissez tôt, choisissez votre voie et arrivez au pas.",
          "كنت تسير بسرعة {0} كم/س على بعد 25 م من الحاجز. السرعة القصوى تنخفض تدريجياً حتى الأكشاك: خفف السرعة مبكراً، واختر مسارك، واصل بسرعة المشي."),
        T("Radar: {0} km/h in a {1} km/h zone. The gendarme waves you in at the car further on.",
          "Radar : {0} km/h dans une zone à {1} km/h. Le gendarme vous fait signe de vous arrêter à la voiture plus loin.",
          "رادار: {0} كم/س في منطقة محددة في {1} كم/س. الدركي يشير إليك بالتوقف عند السيارة في الأمام."),
        T("Radar: {0} km/h in a {1} km/h zone", "Radar : {0} km/h dans une zone à {1} km/h", "رادار: {0} كم/س في منطقة محددة في {1} كم/س"),
    ];

    private static readonly Dictionary<string, (string Fr, string Ar)> RoadsideTexts = new()
    {
        // speed bumps
        ["Took a speed bump far too fast"] = ("Dos-d'âne franchi beaucoup trop vite", "عبرت المطب بسرعة مفرطة جداً"),
        ["Crossed a speed bump too fast"] = ("Dos-d'âne franchi trop vite", "عبرت المطب بسرعة مفرطة"),
        ["Slowed down for the speed bump"] = ("Ralenti pour le dos-d'âne", "خففت السرعة من أجل المطب"),
        ["You slowed down before the bump and crossed it gently."] =
            ("Vous avez ralenti avant le dos-d'âne et l'avez franchi en douceur.", "خففت السرعة قبل المطب وعبرته بلطف."),

        // speed cameras and radar
        ["Flashed by a speed camera"] = ("Flashé par un radar", "التقطك رادار السرعة"),
        ["Over the limit at a speed camera"] = ("Au-dessus de la limite devant un radar", "تجاوزت السرعة القصوى أمام رادار"),
        ["A camera is announced by its sign: but the limit applies everywhere, not only where you are watched."] =
            ("Un radar est annoncé par son panneau : mais la limite s'applique partout, pas seulement là où l'on vous surveille.",
             "الرادار تنبه إليه علامته: لكن السرعة القصوى تطبق في كل مكان، لا فقط حيث تتم مراقبتك."),
        ["Caught by a gendarmerie radar"] = ("Contrôlé par un radar de la gendarmerie", "ضبطك رادار الدرك"),

        // toll plazas
        ["Came into the toll plaza too fast"] = ("Arrivée trop rapide à la gare de péage", "دخلت محطة الأداء بسرعة مفرطة"),
        ["Took the Jawaz lane without a badge"] = ("Voie Jawaz prise sans badge", "سلكت ممر جواز دون شارة"),
        ["The lane marked Jawaz is for vehicles with the electronic toll badge only: its barrier stays down for everyone else. Choose a lane with a green arrow, where you pay at the booth."] =
            ("La voie marquée Jawaz est réservée aux véhicules équipés du badge de télépéage : sa barrière reste baissée pour les autres. Choisissez une voie à flèche verte, où l'on paie à la cabine.",
             "الممر المشار إليه بجواز مخصص للمركبات المزودة بشارة الأداء الإلكتروني فقط: يبقى حاجزه منخفضاً أمام الآخرين. اختر ممراً بسهم أخضر، حيث تؤدي في الكشك."),
        ["Paid at the toll booth"] = ("Péage payé à la cabine", "أديت في كشك الأداء"),
        ["You chose a booth early, stopped at the window and paid. Wait for the barrier to rise before moving off."] =
            ("Vous avez choisi votre cabine tôt, vous êtes arrêté au guichet et avez payé. Attendez que la barrière se lève avant de repartir.",
             "اخترت الكشك مبكراً، ووقفت عند الشباك وأديت. انتظر ارتفاع الحاجز قبل الانطلاق."),
        ["Did not signal when the toll lanes merged"] = ("Pas de clignotant quand les voies du péage se rejoignent", "لم تشر عند اندماج ممرات الأداء"),
        ["Past the booths the lanes close in to two: indicate left before you move across, so the others know where you are going."] =
            ("Après les cabines, les voies se resserrent à deux : mettez le clignotant gauche avant de vous décaler, pour que les autres sachent où vous allez.",
             "بعد الأكشاك تضيق الممرات إلى ممرين: أشر يساراً قبل أن تنتقل، ليعرف الآخرون وجهتك."),
        ["Merged after the toll without looking"] = ("Insertion après le péage sans regarder", "اندمجت بعد الأداء دون أن تنظر"),
        ["Past the booths, cars from every booth fight for the same two lanes: check the left mirror and over your shoulder before moving across."] =
            ("Après les cabines, les voitures de toutes les cabines se disputent les deux mêmes voies : contrôlez le rétroviseur gauche et l'angle mort avant de vous décaler.",
             "بعد الأكشاك تتزاحم سيارات كل الأكشاك على الممرين نفسيهما: راقب المرآة اليسرى والزاوية الميتة قبل أن تنتقل."),
        ["Merged smoothly after the toll"] = ("Insertion fluide après le péage", "اندماج سلس بعد الأداء"),
        ["You signalled, looked and fitted into the traffic as the lanes closed in."] =
            ("Vous avez signalé, regardé et trouvé votre place dans la circulation quand les voies se sont resserrées.",
             "أشرت ونظرت واندمجت في حركة السير عندما ضاقت الممرات."),
        ["Drove through the toll barrier"] = ("Barrière de péage forcée", "اخترقت حاجز الأداء"),
        ["Stop at the booth and wait for the barrier to rise. Breaking it is an offence, and you still owe the toll."] =
            ("Arrêtez-vous à la cabine et attendez que la barrière se lève. La casser est une infraction, et le péage reste dû.",
             "توقف عند الكشك وانتظر ارتفاع الحاجز. كسره مخالفة، ويبقى عليك أداء الرسوم."),
        ["Hit a toll booth island"] = ("Choc contre l'îlot d'une cabine de péage", "اصطدمت بجزيرة كشك الأداء"),
        ["Choose your booth early and come into it slowly, in the middle of its lane."] =
            ("Choisissez votre cabine tôt et entrez-y lentement, au milieu de sa voie.", "اختر الكشك مبكراً وادخله ببطء، في وسط ممره."),

        // grand taxis and carts
        ["Ready for the grand taxi that pulled up"] = ("Prêt pour le grand taxi qui s'est arrêté", "كنت مستعداً لتوقف سيارة الأجرة الكبيرة"),
        ["Grand taxis stop wherever someone waves, often without a signal: keep your distance behind them and pass only when the way is clear."] =
            ("Les grands taxis s'arrêtent partout où quelqu'un leur fait signe, souvent sans clignotant : gardez vos distances derrière eux et ne dépassez que si la voie est libre.",
             "سيارات الأجرة الكبيرة تتوقف حيثما أشار إليها أحد، وغالباً دون إشارة: حافظ على مسافتك خلفها ولا تتجاوز إلا والطريق خالية."),
        ["A cart turns off across the road"] = ("Une charrette tourne en travers de la route", "عربة تنعطف عبر الطريق"),
        ["Carts turn into fields and tracks with no more warning than a raised arm. Hang back behind a cart, and pass it only when you can see where it is going."] =
            ("Les charrettes tournent vers les champs et les pistes sans autre avertissement qu'un bras levé. Restez en retrait derrière une charrette et ne la dépassez que lorsque vous voyez où elle va.",
             "العربات تنعطف نحو الحقول والمسالك دون تنبيه سوى يد مرفوعة. ابق متأخراً خلف العربة ولا تتجاوزها إلا عندما ترى وجهتها."),
        ["Sounded the horn at a cart"] = ("Klaxon devant une charrette", "استعملت المنبه أمام عربة"),
        ["A horse or a donkey can take fright at the horn and bolt into the road. Pass a cart slowly and give it plenty of room, without hooting."] =
            ("Un cheval ou un âne peut s'effrayer du klaxon et s'emballer sur la route. Dépassez une charrette lentement, avec beaucoup d'espace, sans klaxonner.",
             "قد يفزع الحصان أو الحمار من المنبه ويندفع إلى الطريق. تجاوز العربة ببطء واترك لها مسافة واسعة، دون استعمال المنبه."),
    };
}
