namespace ElDriving.Services;

/// <summary>French and Arabic for the vehicle checks (/checks, Data/VehicleChecks.cs) and for sharing a drive (/replay, the debrief's share bar).</summary>
internal static class LocalizationChecks
{
    public static string? Translate(string language, string source) =>
        Texts.TryGetValue(source, out var t) ? language switch { "fr" => t.Fr, "ar" => t.Ar, _ => null } : null;

    private static readonly Dictionary<string, (string Fr, string Ar)> Texts = new()
    {
        // ------------------------------------------------------------ the checks page
        ["Vehicle checks — ElDriving"] = ("Vérifications du véhicule — ElDriving", "فحص المركبة — ElDriving"),
        ["Vehicle checks"] = ("Vérifications du véhicule", "فحص المركبة"),
        ["Before you set off"] = ("Avant de partir", "قبل الانطلاق"),
        ["A good driver checks the car before setting off: the driver's seat and mirrors, the warning lights, the tyres and the levels. Four short stations, with the reason after every answer."] =
            ("Un bon conducteur vérifie sa voiture avant de partir : le poste de conduite et les rétroviseurs, les voyants, les pneus et les niveaux. Quatre courts ateliers, avec l'explication après chaque réponse.",
             "السائق الجيد يفحص سيارته قبل الانطلاق: مقعد السائق والمرايا، والأضواء التحذيرية، والعجلات، والمستويات. أربع محطات قصيرة، مع الشرح بعد كل جواب."),
        ["The cockpit drill"] = ("L'installation au poste de conduite", "الاستعداد في مقعد السائق"),
        ["Get ready in the driver's seat, in the right order."] = ("Installez-vous au volant, dans le bon ordre.", "استعد في مقعد السائق بالترتيب الصحيح."),
        ["★★★ no mistake · ★★ up to three mistakes · ★ more than three."] = ("★★★ aucune erreur · ★★ jusqu'à trois erreurs · ★ plus de trois.", "★★★ بلا خطأ · ★★ حتى ثلاثة أخطاء · ★ أكثر من ثلاثة."),
        ["Start the checks"] = ("Commencer les vérifications", "ابدأ الفحص"),
        ["You have just got into the car. Tap the steps in the order you would do them."] =
            ("Vous venez de monter dans la voiture. Touchez les étapes dans l'ordre où vous les feriez.", "صعدت للتو إلى السيارة. المس الخطوات بالترتيب الذي ستقوم بها فيه."),
        ["Your order"] = ("Votre ordre", "ترتيبك"),
        ["Steps to place"] = ("Étapes à placer", "الخطوات المتبقية"),
        ["Undo"] = ("Annuler", "تراجع"),
        ["Check my order"] = ("Vérifier mon ordre", "تحقق من ترتيبي"),
        ["Right: a safe order."] = ("Juste : un ordre sûr.", "صحيح: ترتيب آمن."),
        ["{0} step out of order"] = ("{0} étape dans le désordre", "{0} خطوة في غير مكانها"),
        ["{0} steps out of order"] = ("{0} étapes dans le désordre", "{0} خطوات في غير مكانها"),
        ["A good order: doors, seat, head restraint, steering wheel, mirrors, belt, handbrake and neutral, then the engine."] =
            ("Un bon ordre : portières, siège, appui-tête, volant, rétroviseurs, ceinture, frein à main et point mort, puis le moteur.",
             "ترتيب جيد: الأبواب، المقعد، مسند الرأس، المقود، المرايا، الحزام، فرامل اليد والوضع المحايد، ثم المحرك."),
        ["Next station"] = ("Atelier suivant", "المحطة التالية"),
        ["Right."] = ("Juste.", "صحيح."),
        ["See my result"] = ("Voir mon résultat", "عرض نتيجتي"),
        ["Next"] = ("Suivant", "التالي"),
        ["Ready to go"] = ("Prêt à partir", "جاهز للانطلاق"),
        ["Nearly there"] = ("Presque", "اقتربت"),
        ["No mistake: you know your car."] = ("Aucune erreur : vous connaissez votre voiture.", "بلا أي خطأ: أنت تعرف سيارتك."),
        ["{0} mistake"] = ("{0} erreur", "{0} خطأ"),
        ["{0} mistakes"] = ("{0} erreurs", "{0} أخطاء"),
        ["To remember"] = ("À retenir", "للتذكر"),
        ["Now move off: Look before you go"] = ("Maintenant, démarrez : Regarder avant de partir", "الآن انطلق: انظر قبل أن تتحرك"),
        ["Before you set off: the cockpit drill, the dashboard warning lights, the tyres and the levels under the bonnet."] =
            ("Avant de partir : l'installation au volant, les voyants du tableau de bord, les pneus et les niveaux sous le capot.",
             "قبل الانطلاق: الاستعداد في مقعد السائق، وأضواء لوحة القيادة التحذيرية، والعجلات، والمستويات تحت غطاء المحرك."),

        // ------------------------------------------------------------ pictures (for screen readers)
        ["A red light shaped like an oil can with a drop"] = ("Un voyant rouge en forme de burette d'huile avec une goutte", "ضوء أحمر على شكل إبريق زيت مع قطرة"),
        ["A red light: a thermometer above waves"] = ("Un voyant rouge : un thermomètre au-dessus de vagues", "ضوء أحمر: ميزان حرارة فوق أمواج"),
        ["A red light: an exclamation mark in a circle between two arcs"] = ("Un voyant rouge : un point d'exclamation dans un cercle entre deux arcs", "ضوء أحمر: علامة تعجب داخل دائرة بين قوسين"),
        ["A red light shaped like a battery"] = ("Un voyant rouge en forme de batterie", "ضوء أحمر على شكل بطارية"),
        ["An amber light shaped like an engine"] = ("Un voyant orange en forme de moteur", "ضوء برتقالي على شكل محرك"),
        ["An amber light: the letters ABS in a circle between two arcs"] = ("Un voyant orange : les lettres ABS dans un cercle entre deux arcs", "ضوء برتقالي: الحروف ABS داخل دائرة بين قوسين"),
        ["An amber light: an exclamation mark inside the outline of a tyre"] = ("Un voyant orange : un point d'exclamation dans le contour d'un pneu", "ضوء برتقالي: علامة تعجب داخل شكل عجلة"),
        ["A blue light: a headlamp with straight beams"] = ("Un voyant bleu : un phare aux rayons droits", "ضوء أزرق: مصباح بأشعة مستقيمة"),
        ["A green light: a headlamp with beams pointing down"] = ("Un voyant vert : un phare aux rayons inclinés vers le bas", "ضوء أخضر: مصباح بأشعة مائلة إلى الأسفل"),
        ["Close-up of a tyre's tread and its grooves"] = ("Gros plan de la bande de roulement d'un pneu et de ses rainures", "صورة مقربة لمداس عجلة وأخاديده"),
        ["A wheel with a bulge on the side of its tyre"] = ("Une roue avec une hernie sur le flanc du pneu", "عجلة بها انتفاخ على جانب إطارها"),
        ["A tyre pressure gauge and the label in the door frame"] = ("Un manomètre de pneu et l'étiquette dans l'encadrement de la portière", "مقياس ضغط العجلات والملصق في إطار الباب"),
        ["A tyre tread worn more on one edge"] = ("Une bande de roulement plus usée d'un côté", "مداس عجلة متآكل أكثر من جهة واحدة"),
        ["The engine oil dipstick"] = ("La jauge d'huile moteur", "مقياس زيت المحرك"),
        ["The coolant reservoir of a hot engine"] = ("Le vase d'expansion d'un moteur chaud", "خزان سائل التبريد لمحرك ساخن"),
        ["The brake fluid reservoir"] = ("Le réservoir de liquide de frein", "خزان سائل الفرامل"),
        ["The back of a car and its reflection in a shop window"] = ("L'arrière d'une voiture et son reflet dans une vitrine", "مؤخرة سيارة وانعكاسها على واجهة محل"),

        // ------------------------------------------------------------ the cockpit drill
        ["Check that every door is shut"] = ("Vérifiez que toutes les portières sont fermées", "تأكد من أن كل الأبواب مغلقة"),
        ["Seat: press the clutch to the floor with your knee still a little bent"] = ("Siège : enfoncez l'embrayage à fond, le genou encore un peu plié", "المقعد: اضغط القابض حتى النهاية والركبة ما زالت منثنية قليلاً"),
        ["Head restraint: its top level with the top of your head"] = ("Appui-tête : son haut au niveau du haut de votre tête", "مسند الرأس: أعلاه في مستوى أعلى رأسك"),
        ["Steering wheel: your wrists rest on its top with your arms out straight"] = ("Volant : vos poignets reposent sur son sommet, bras tendus", "المقود: معصماك على أعلاه وذراعاك ممدودتان"),
        ["Mirrors: the interior one, then the two door mirrors"] = ("Rétroviseurs : l'intérieur, puis les deux extérieurs", "المرايا: الداخلية ثم المرآتان الجانبيتان"),
        ["Seat belt: flat across the hips and the shoulder, not twisted"] = ("Ceinture : à plat sur le bassin et l'épaule, sans torsion", "حزام السلامة: مسطح على الورك والكتف وغير ملتوٍ"),
        ["Handbrake on, gear lever in neutral (P with an automatic)"] = ("Frein à main serré, levier au point mort (P en boîte automatique)", "فرامل اليد مشدودة وذراع السرعات في الوضع المحايد (P في العلبة الأوتوماتيكية)"),
        ["Start the engine and watch the warning lights go out"] = ("Démarrez le moteur et regardez les voyants s'éteindre", "شغّل المحرك وراقب انطفاء الأضواء التحذيرية"),
        ["Set the seat before the mirrors: moving the seat changes what the mirrors show."] =
            ("Réglez le siège avant les rétroviseurs : bouger le siège change ce qu'ils montrent.", "اضبط المقعد قبل المرايا: تحريك المقعد يغير ما تظهره."),
        ["Set the seat before the steering wheel: the wheel is adjusted to where you sit."] =
            ("Réglez le siège avant le volant : le volant se règle selon votre position.", "اضبط المقعد قبل المقود: يُضبط المقود حسب جلستك."),
        ["Set the head restraint once you sit where you will drive: it is placed for your head in that position."] =
            ("Réglez l'appui-tête une fois assis à votre place de conduite : il se règle pour votre tête dans cette position.", "اضبط مسند الرأس بعد أن تجلس في وضع السياقة: فهو يُضبط لرأسك في هذا الوضع."),
        ["Fasten the belt once the seat is set: moving the seat afterwards leaves it slack or too tight."] =
            ("Bouclez la ceinture une fois le siège réglé : bouger le siège ensuite la rend lâche ou trop serrée.", "اربط الحزام بعد ضبط المقعد: تحريك المقعد بعده يجعله مرتخياً أو مشدوداً أكثر من اللازم."),
        ["Handbrake on and gear in neutral before the engine starts, so the car cannot jump forward."] =
            ("Frein à main serré et point mort avant de démarrer, pour que la voiture ne bondisse pas.", "فرامل اليد مشدودة والوضع المحايد قبل التشغيل، حتى لا تقفز السيارة إلى الأمام."),
        ["Belt on before the engine starts: then you are ready to drive."] =
            ("Ceinture bouclée avant de démarrer : vous êtes alors prêt à rouler.", "الحزام مربوط قبل التشغيل: حينها تكون مستعداً للسياقة."),
        ["Set the mirrors before you start: once you drive, there is no time to adjust them."] =
            ("Réglez les rétroviseurs avant de démarrer : en roulant, vous n'avez plus le temps.", "اضبط المرايا قبل التشغيل: أثناء السير لا وقت لضبطها."),

        // ------------------------------------------------------------ dashboard warning lights
        ["Dashboard warning lights"] = ("Les voyants du tableau de bord", "أضواء لوحة القيادة التحذيرية"),
        ["Red means stop, amber means have it checked, green and blue tell you something is on."] =
            ("Rouge : arrêtez-vous ; orange : faites contrôler ; vert et bleu : un équipement est allumé.", "الأحمر: توقف، البرتقالي: افحصها، الأخضر والأزرق: شيء ما مشتغل."),
        ["This light comes on while you are driving. What do you do?"] = ("Ce voyant s'allume pendant que vous roulez. Que faites-vous ?", "يشتعل هذا الضوء أثناء السياقة. ماذا تفعل؟"),
        ["Stop as soon as it is safe and switch off the engine"] = ("Arrêtez-vous dès que c'est sans danger et coupez le moteur", "توقف حالما يكون ذلك آمناً وأطفئ المحرك"),
        ["Drive on carefully and have it checked soon"] = ("Continuez prudemment et faites contrôler rapidement", "واصل بحذر وافحصها قريباً"),
        ["Nothing is wrong: it shows that something is switched on"] = ("Rien d'anormal : il indique qu'un équipement est allumé", "لا شيء غير عادي: يبين أن شيئاً ما مشتغل"),
        ["Oil pressure. Without oil pressure the engine is destroyed within minutes: stop, switch off, check the level, and do not drive on if the light stays on."] =
            ("Pression d'huile. Sans pression d'huile, le moteur est détruit en quelques minutes : arrêtez-vous, coupez le moteur, vérifiez le niveau, et ne repartez pas si le voyant reste allumé.",
             "ضغط الزيت. بدون ضغط الزيت يتلف المحرك في دقائق: توقف وأطفئ المحرك وافحص المستوى، ولا تواصل إذا بقي الضوء مشتعلاً."),
        ["Engine temperature. The engine is overheating: stop and switch off. Do not open the coolant cap while it is hot."] =
            ("Température moteur. Le moteur surchauffe : arrêtez-vous et coupez-le. N'ouvrez pas le bouchon du liquide de refroidissement tant qu'il est chaud.",
             "حرارة المحرك. المحرك يسخن أكثر من اللازم: توقف وأطفئه. لا تفتح غطاء سائل التبريد وهو ساخن."),
        ["Brake system. If the handbrake is off, the brake fluid may be low or the brakes faulty: stop and do not drive on."] =
            ("Système de freinage. Si le frein à main est desserré, le liquide de frein est peut-être bas ou les freins défaillants : arrêtez-vous et ne repartez pas.",
             "نظام الفرامل. إذا كانت فرامل اليد غير مشدودة، فقد يكون سائل الفرامل ناقصاً أو الفرامل معطلة: توقف ولا تواصل."),
        ["Battery charge. The battery is no longer being charged, and the engine will soon cut out: stop safely and get help."] =
            ("Charge de la batterie. La batterie ne se recharge plus et le moteur va bientôt caler : arrêtez-vous en sécurité et appelez de l'aide.",
             "شحن البطارية. لم تعد البطارية تُشحن وسيتوقف المحرك قريباً: توقف بأمان واطلب المساعدة."),
        ["Engine fault. The engine still runs but a fault has been found: drive gently and have it checked soon. If it flashes, stop."] =
            ("Défaut moteur. Le moteur tourne encore mais une panne a été détectée : roulez en douceur et faites-le contrôler rapidement. S'il clignote, arrêtez-vous.",
             "عطل في المحرك. ما زال المحرك يعمل لكن اكتُشف عطل: سر بهدوء وافحصه قريباً. وإذا كان يومض فتوقف."),
        ["ABS. The brakes still work, but the wheels can lock under hard braking: leave more room and have it checked."] =
            ("ABS. Les freins fonctionnent encore, mais les roues peuvent se bloquer en freinage fort : gardez plus de distance et faites contrôler.",
             "ABS. ما زالت الفرامل تعمل، لكن العجلات قد تنغلق عند الفرملة القوية: اترك مسافة أكبر وافحصها."),
        ["Tyre pressure. A tyre has lost air: slow down and check the pressures as soon as you can."] =
            ("Pression des pneus. Un pneu a perdu de l'air : ralentissez et contrôlez les pressions dès que possible.",
             "ضغط العجلات. فقدت إحدى العجلات هواءً: خفف السرعة وافحص الضغط في أقرب وقت."),
        ["Main beam (blue). Your full headlights are on: dip them for oncoming traffic and for the car you follow."] =
            ("Feux de route (bleu). Vos pleins phares sont allumés : passez en croisement face aux véhicules venant en sens inverse et derrière celui que vous suivez.",
             "أضواء الطريق (أزرق). أضواؤك الكاملة مشتعلة: انتقل إلى أضواء التقابل أمام القادمين من الاتجاه المعاكس وخلف من تتبعه."),
        ["Dipped headlights (green). They are on, as they should be at night, in rain and in tunnels."] =
            ("Feux de croisement (vert). Ils sont allumés, comme il se doit la nuit, sous la pluie et dans les tunnels.",
             "أضواء التقابل (أخضر). إنها مشتعلة كما ينبغي ليلاً وتحت المطر وفي الأنفاق."),

        // ------------------------------------------------------------ tyres
        ["Tyres"] = ("Les pneus", "العجلات"),
        ["Your only contact with the road: a few square centimetres each. Look at them before every trip."] =
            ("Votre seul contact avec la route : quelques centimètres carrés chacun. Regardez-les avant chaque trajet.", "صلتك الوحيدة بالطريق: بضعة سنتيمترات مربعة لكل عجلة. انظر إليها قبل كل رحلة."),
        ["The tread has worn down to the small bars at the bottom of its grooves. You…"] =
            ("La bande de roulement est usée jusqu'aux petits témoins au fond des rainures. Vous…", "تآكل المداس حتى الحواجز الصغيرة في قعر أخاديده. أنت…"),
        ["Have the tyre replaced before driving on it"] = ("Faites remplacer le pneu avant de rouler avec", "تستبدل العجلة قبل السير بها"),
        ["Drive on: it still has grooves"] = ("Continuez : il a encore des rainures", "تواصل: ما زالت فيها أخاديد"),
        ["Let some air out to widen the grip"] = ("Dégonflez un peu pour élargir l'adhérence", "تُفرغ بعض الهواء لتوسيع التماسك"),
        ["The bars in the grooves (about 1.6 mm high) mark the wear limit. A tyre worn down to them grips badly in the wet and must be replaced."] =
            ("Les témoins dans les rainures (environ 1,6 mm) marquent la limite d'usure. Un pneu usé jusqu'à eux adhère mal sur route mouillée et doit être remplacé.",
             "الحواجز في الأخاديد (نحو 1,6 مم) تحدد حد التآكل. العجلة التي تآكلت حتى مستواها تتماسك بشكل سيئ على الطريق المبلل ويجب استبدالها."),
        ["There is a bulge on the side of a tyre. You…"] = ("Il y a une hernie sur le flanc d'un pneu. Vous…", "يوجد انتفاخ على جانب إحدى العجلات. أنت…"),
        ["Fit the spare wheel: the tyre could burst"] = ("Montez la roue de secours : le pneu pourrait éclater", "تركب العجلة الاحتياطية: قد تنفجر العجلة"),
        ["Pump it up harder"] = ("Le gonflez davantage", "تزيد ضغطها"),
        ["Drive slowly to the next town on it"] = ("Roulez doucement avec jusqu'à la prochaine ville", "تسير بها ببطء حتى المدينة التالية"),
        ["A bulge means the inside of the tyre is damaged, often after hitting a kerb or a pothole. It can burst at any moment: do not drive on it."] =
            ("Une hernie signifie que l'intérieur du pneu est abîmé, souvent après un choc contre un trottoir ou un nid-de-poule. Il peut éclater à tout moment : ne roulez pas avec.",
             "الانتفاخ يعني أن داخل العجلة متضرر، غالباً بعد الاصطدام بالرصيف أو بحفرة. قد تنفجر في أي لحظة: لا تسر بها."),
        ["When and how do you check the tyre pressures?"] = ("Quand et comment contrôlez-vous la pression des pneus ?", "متى وكيف تفحص ضغط العجلات؟"),
        ["With the tyres cold, to the figures in the handbook or on the label in the door frame"] =
            ("Pneus froids, selon les valeurs du carnet ou de l'étiquette dans l'encadrement de la portière", "والعجلات باردة، حسب القيم في الدليل أو على الملصق في إطار الباب"),
        ["Right after a long drive at speed"] = ("Juste après un long trajet rapide", "مباشرة بعد رحلة طويلة بسرعة"),
        ["Only when a tyre looks flat"] = ("Seulement quand un pneu paraît dégonflé", "فقط عندما تبدو عجلة فارغة"),
        ["Warm tyres read high. The right pressures are in the handbook, often also on a label in the door frame or the fuel flap, with higher figures for a loaded car. The spare wheel too."] =
            ("Des pneus chauds affichent une pression trop haute. Les bonnes pressions sont dans le carnet, souvent aussi sur une étiquette dans l'encadrement de la portière ou la trappe à carburant, avec des valeurs plus fortes pour une voiture chargée. Sans oublier la roue de secours.",
             "العجلات الساخنة تعطي قراءة مرتفعة. الضغط المناسب في دليل المركبة، وغالباً على ملصق في إطار الباب أو غطاء خزان الوقود، مع قيم أعلى للسيارة المحملة. والعجلة الاحتياطية أيضاً."),
        ["One edge of a front tyre is much more worn than the other. You…"] = ("Un bord d'un pneu avant est bien plus usé que l'autre. Vous…", "إحدى حافتي عجلة أمامية متآكلة أكثر بكثير من الأخرى. أنت…"),
        ["Have the wheel alignment checked"] = ("Faites contrôler le parallélisme", "تفحص توازي العجلات"),
        ["Do nothing: tyres always wear like that"] = ("Ne faites rien : les pneus s'usent toujours ainsi", "لا تفعل شيئاً: العجلات تتآكل دائماً هكذا"),
        ["Swap it with the spare and forget it"] = ("L'échangez avec la roue de secours et n'y pensez plus", "تستبدلها بالاحتياطية وتنسى الأمر"),
        ["Wear on one edge shows that the wheels are out of line (or the pressure is wrong). It ruins tyres fast and can make the car pull to one side."] =
            ("Une usure d'un seul côté montre un défaut de parallélisme (ou une mauvaise pression). Elle abîme vite les pneus et peut faire tirer la voiture d'un côté.",
             "التآكل من جهة واحدة يدل على خلل في توازي العجلات (أو ضغط غير مناسب). يتلف العجلات بسرعة وقد يجعل السيارة تنحرف إلى جهة."),

        // ------------------------------------------------------------ under the bonnet and the lights
        ["Under the bonnet and the lights"] = ("Sous le capot et les feux", "تحت غطاء المحرك والأضواء"),
        ["Check the levels on level ground with the engine cold, and the lights before you leave."] =
            ("Contrôlez les niveaux sur sol plat, moteur froid, et les feux avant de partir.", "افحص المستويات على أرض مستوية والمحرك بارد، والأضواء قبل الانطلاق."),
        ["The oil on the dipstick is below the MIN mark. You…"] = ("L'huile sur la jauge est sous le repère MIN. Vous…", "الزيت على المقياس تحت علامة MIN. أنت…"),
        ["Top up with the right oil, a little at a time, until it is between MIN and MAX"] =
            ("Complétez avec l'huile préconisée, peu à peu, jusqu'entre MIN et MAX", "تضيف الزيت المناسب شيئاً فشيئاً حتى يصبح بين MIN وMAX"),
        ["Fill it well above MAX to be safe"] = ("Remplissez bien au-dessus de MAX par sécurité", "تملؤه فوق MAX بكثير احتياطاً"),
        ["Wait for the oil light to come on"] = ("Attendez que le voyant d'huile s'allume", "تنتظر اشتعال ضوء الزيت"),
        ["Check on level ground, a few minutes after stopping the engine, and wipe the dipstick before reading it. Too little oil wears the engine; too much harms it too."] =
            ("Contrôlez sur sol plat, quelques minutes après l'arrêt du moteur, et essuyez la jauge avant de la lire. Trop peu d'huile use le moteur ; trop lui nuit aussi.",
             "افحص على أرض مستوية، بعد دقائق من إطفاء المحرك، وامسح المقياس قبل قراءته. قلة الزيت تُتلف المحرك، وكثرته تضره أيضاً."),
        ["The engine is hot and you want to check the coolant. You…"] = ("Le moteur est chaud et vous voulez contrôler le liquide de refroidissement. Vous…", "المحرك ساخن وتريد فحص سائل التبريد. أنت…"),
        ["Wait for the engine to cool down before opening the cap"] = ("Attendez que le moteur refroidisse avant d'ouvrir le bouchon", "تنتظر أن يبرد المحرك قبل فتح الغطاء"),
        ["Open the cap at once to let the steam out"] = ("Ouvrez tout de suite le bouchon pour laisser sortir la vapeur", "تفتح الغطاء فوراً ليخرج البخار"),
        ["Pour cold water over the engine"] = ("Versez de l'eau froide sur le moteur", "تصب ماءً بارداً على المحرك"),
        ["The hot coolant is under pressure: it can spurt out and burn you. Open the cap only when the engine is cold, then top up between MIN and MAX."] =
            ("Le liquide chaud est sous pression : il peut jaillir et vous brûler. N'ouvrez le bouchon que moteur froid, puis complétez entre MIN et MAX.",
             "السائل الساخن تحت الضغط: قد يندفع ويحرقك. لا تفتح الغطاء إلا والمحرك بارد، ثم أكمل بين MIN وMAX."),
        ["The brake fluid has dropped below MIN. You…"] = ("Le liquide de frein est descendu sous MIN. Vous…", "نزل سائل الفرامل تحت MIN. أنت…"),
        ["Have the brakes checked: it can mean worn pads or a leak"] = ("Faites contrôler les freins : cela peut signaler des plaquettes usées ou une fuite", "تفحص الفرامل: قد يعني ذلك وسائد متآكلة أو تسرباً"),
        ["Top it up with water"] = ("Complétez avec de l'eau", "تكمله بالماء"),
        ["Nothing: it only matters in the rain"] = ("Rien : cela ne compte que sous la pluie", "لا شيء: لا يهم ذلك إلا تحت المطر"),
        ["The level falls slowly as the brake pads wear, and quickly with a leak. Either way the brakes need a mechanic. Never put water in the brake circuit."] =
            ("Le niveau baisse lentement avec l'usure des plaquettes, et vite en cas de fuite. Dans les deux cas, il faut un mécanicien. Ne mettez jamais d'eau dans le circuit de freinage.",
             "ينخفض المستوى ببطء مع تآكل الوسائد، وبسرعة عند وجود تسرب. وفي الحالتين تحتاج الفرامل إلى ميكانيكي. لا تضع الماء أبداً في دائرة الفرامل."),
        ["Alone, how do you check that your brake lights work?"] = ("Seul, comment vérifiez-vous que vos feux stop fonctionnent ?", "وحدك، كيف تتحقق من أن أضواء الفرامل تعمل؟"),
        ["Press the brake in front of a wall or a shop window and look at the reflection"] = ("Freinez devant un mur ou une vitrine et regardez le reflet", "تضغط الفرامل أمام جدار أو واجهة محل وتنظر إلى الانعكاس"),
        ["Brake hard on the road and see if anyone flashes"] = ("Freinez fort sur la route et voyez si quelqu'un fait un appel de phares", "تفرمل بقوة على الطريق وترى إن كان أحد يومض بأضوائه"),
        ["You cannot check them alone"] = ("Impossible de les vérifier seul", "لا يمكنك فحصها وحدك"),
        ["A reflection behind you, or someone standing behind the car, shows the brake lights, the indicators and the rear lights. Walk round the car to check the others."] =
            ("Un reflet derrière vous, ou quelqu'un derrière la voiture, montre les feux stop, les clignotants et les feux arrière. Faites le tour de la voiture pour les autres.",
             "الانعكاس خلفك، أو شخص يقف خلف السيارة، يُظهر أضواء الفرامل والإشارات والأضواء الخلفية. در حول السيارة لفحص الباقي."),

        // ------------------------------------------------------------ sharing a drive
        ["Show this drive to someone"] = ("Montrer ce trajet à quelqu'un", "اعرض هذه السياقة على شخص ما"),
        ["Save the replay and the examiner's remarks as a file. Your instructor or a friend opens it on the replay page, in their own language."] =
            ("Enregistrez le replay et les remarques de l'examinateur dans un fichier. Votre moniteur ou un ami l'ouvre sur la page replay, dans sa propre langue.",
             "احفظ الإعادة وملاحظات الممتحن في ملف. يفتحه مدربك أو صديقك في صفحة الإعادة بلغته."),
        ["They can also race your ghost on the same course."] = ("Il peut aussi affronter votre fantôme sur le même parcours.", "ويمكنه أيضاً منافسة شبحك على المسار نفسه."),
        ["Share"] = ("Partager", "مشاركة"),
        ["Download the drive file"] = ("Télécharger le fichier du trajet", "تنزيل ملف السياقة"),
        ["Open a drive file"] = ("Ouvrir un fichier de trajet", "فتح ملف سياقة"),
        ["My drive on ElDriving"] = ("Mon trajet sur ElDriving", "سياقتي على ElDriving"),
        ["Open it on the ElDriving replay page to watch it."] = ("Ouvrez-le sur la page replay d'ElDriving pour le regarder.", "افتحه في صفحة الإعادة على ElDriving لمشاهدته."),
        ["Sent. Whoever gets it can open it on the replay page."] = ("Envoyé. Le destinataire peut l'ouvrir sur la page replay.", "أُرسل. يمكن لمن يستلمه فتحه في صفحة الإعادة."),
        ["Saved as {0}. Send it to your instructor: they open it on the replay page."] =
            ("Enregistré sous {0}. Envoyez-le à votre moniteur : il l'ouvre sur la page replay.", "حُفظ باسم {0}. أرسله إلى مدربك ليفتحه في صفحة الإعادة."),
        ["The drive file could not be made on this device."] = ("Le fichier du trajet n'a pas pu être créé sur cet appareil.", "تعذر إنشاء ملف السياقة على هذا الجهاز."),
        ["Race the shared ghost"] = ("Affronter le fantôme partagé", "نافس الشبح المشارَك"),
        ["{0} stars in {1}"] = ("{0} étoiles en {1}", "{0} نجوم في {1}"),
        ["{0} stars"] = ("{0} étoiles", "{0} نجوم"),

        // ------------------------------------------------------------ the replay page
        ["Watch a shared drive — ElDriving"] = ("Regarder un trajet partagé — ElDriving", "مشاهدة سياقة مشارَكة — ElDriving"),
        ["Practice · Shared drive"] = ("Entraînement · Trajet partagé", "التدريب · سياقة مشارَكة"),
        ["Watch a shared drive"] = ("Regarder un trajet partagé", "مشاهدة سياقة مشارَكة"),
        ["Open a drive file somebody sent you (it ends in .eldrive) to watch the replay and read the examiner's remarks."] =
            ("Ouvrez un fichier de trajet que l'on vous a envoyé (il se termine par .eldrive) pour regarder le replay et lire les remarques de l'examinateur.",
             "افتح ملف سياقة أُرسل إليك (ينتهي بـ ‎.eldrive) لمشاهدة الإعادة وقراءة ملاحظات الممتحن."),
        ["Open a drive file a learner sent you to watch the replay and read the examiner's remarks."] =
            ("Ouvrez le fichier qu'un élève vous a envoyé pour regarder le replay et lire les remarques de l'examinateur.",
             "افتح ملفاً أرسله إليك متعلم لمشاهدة الإعادة وقراءة ملاحظات الممتحن."),
        ["Choose a drive file"] = ("Choisir un fichier de trajet", "اختر ملف سياقة"),
        ["The file is opened on this device only: nothing is uploaded."] = ("Le fichier est ouvert sur cet appareil uniquement : rien n'est envoyé.", "يُفتح الملف على هذا الجهاز فقط: لا يُرفع أي شيء."),
        ["Opening…"] = ("Ouverture…", "جارٍ الفتح…"),
        ["Top-down replay of the shared drive"] = ("Replay vu du dessus du trajet partagé", "إعادة السياقة المشارَكة من الأعلى"),
        ["Race this ghost"] = ("Affronter ce fantôme", "نافس هذا الشبح"),
        ["Drive the same drill on the same course, against this attempt."] = ("Faites le même exercice sur le même parcours, contre cette tentative.", "قم بالتمرين نفسه على المسار نفسه، في مواجهة هذه المحاولة."),
        ["This file is too big to be a drive file."] = ("Ce fichier est trop gros pour être un fichier de trajet.", "هذا الملف أكبر من أن يكون ملف سياقة."),
        ["The file could not be read."] = ("Le fichier n'a pas pu être lu.", "تعذرت قراءة الملف."),
        ["The file is too big."] = ("Le fichier est trop gros.", "الملف كبير جداً."),
        ["Not an ElDriving drive file."] = ("Ce n'est pas un fichier de trajet ElDriving.", "ليس ملف سياقة من ElDriving."),
        ["This drive was saved by a newer version of ElDriving."] = ("Ce trajet a été enregistré par une version plus récente d'ElDriving.", "حُفظت هذه السياقة بإصدار أحدث من ElDriving."),
        ["The drive file is damaged."] = ("Le fichier du trajet est endommagé.", "ملف السياقة تالف."),
    };
}
