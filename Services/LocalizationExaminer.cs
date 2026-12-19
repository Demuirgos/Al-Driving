using System.Text.RegularExpressions;

namespace ElDriving.Services;

/// <summary>
/// French and Arabic for the examiner: the spoken instructions of the test manoeuvres, the mirror and reaction checks,
/// the verdict and the debrief. Messages with numbers in them are matched by template; "Examiner: …" and
/// "Repeated fault: …" translate what follows with the whole catalogue.
/// </summary>
internal static class LocalizationExaminer
{
    public static string? Translate(string language, string source, Func<string, string> inner)
    {
        if (language is not ("fr" or "ar")) return null;
        bool fr = language == "fr";
        if (Texts.TryGetValue(source, out var t)) return fr ? t.Fr : t.Ar;
        if (source.StartsWith("Examiner: ", StringComparison.Ordinal))
            return (fr ? "Examinateur : " : "الممتحن: ") + inner(source["Examiner: ".Length..]);
        if (source.StartsWith("Repeated fault: ", StringComparison.Ordinal))
            return (fr ? "Faute répétée : " : "خطأ متكرر: ") + inner(source["Repeated fault: ".Length..]);
        foreach (var (match, tFr, tAr) in Templates)
        {
            var m = match.Match(source);
            if (!m.Success) continue;
            var values = m.Groups.Cast<Group>().Skip(1).Select(g => Words.TryGetValue(g.Value, out var w) ? (fr ? w.Fr : w.Ar) : g.Value).ToArray();
            return string.Format(fr ? tFr : tAr, values);
        }
        return null;
    }

    private static (Regex, string, string) T(string en, string fr, string ar) =>
        (new Regex("^" + Regex.Replace(Regex.Escape(en), @"\\\{\d\}|\{\d\}", "(.+?)") + "$", RegexOptions.CultureInvariant), fr, ar);

    private static readonly Dictionary<string, (string Fr, string Ar)> Words = new()
    {
        ["left"] = ("à gauche", "يساراً"), ["right"] = ("à droite", "يميناً"),
        ["the vehicle ahead braking hard"] = ("le véhicule devant qui freinait fort", "المركبة الأمامية وهي تفرمل بقوة"),
        ["a driver weaving ahead"] = ("un conducteur qui zigzaguait devant", "سائق يتمايل أمامك"),
        ["animals on the road"] = ("des animaux sur la route", "حيوانات على الطريق"),
        ["a child stepping into the road"] = ("un enfant qui s'engageait sur la chaussée", "طفل يدخل إلى الطريق"),
        ["a pedestrian stepping into the road"] = ("un piéton qui s'engageait sur la chaussée", "راجل يدخل إلى الطريق"),
    };

    // More specific first: "Slow to react to the emergency stop (…)" before "Slow to react to {0}".
    private static readonly (Regex Match, string Fr, string Ar)[] Templates =
    [
        T("Slow to react to the emergency stop ({0} s)", "Réaction lente à l'arrêt d'urgence ({0} s)", "رد فعل بطيء في التوقف الاضطراري ({0} ث)"),
        T("Slow to react to {0}", "Réaction lente face à {0}", "رد فعل بطيء أمام {0}"),
        T("Turned {0} without checking the {1} mirror", "Tourné {0} sans contrôler le rétroviseur {1}", "انعطفت {0} دون مراقبة المرآة {1}"),
        T("Too fast for your headlights ({0} km/h)", "Trop vite pour la portée des phares ({0} km/h)", "سرعة تفوق مدى المصابيح ({0} كم/س)"),
        T("Too fast over the brow of the hill ({0} km/h)", "Trop vite au sommet de la côte ({0} km/h)", "سرعة مفرطة عند قمة المرتفع ({0} كم/س)"),
        T("Did not brake firmly enough ({0} m/s²)", "Freinage pas assez énergique ({0} m/s²)", "فرملة غير كافية ({0} م/ث²)"),
        T("Took {0} moves to turn round", "Demi-tour en {0} manœuvres", "نصف دورة في {0} حركات"),
        T("Drifted {0} m off the line while reversing", "Écart de {0} m de la ligne en marche arrière", "انحراف {0} م عن الخط أثناء الرجوع إلى الخلف"),
        T("Reversed too fast ({0} km/h)", "Marche arrière trop rapide ({0} km/h)", "رجوع إلى الخلف بسرعة مفرطة ({0} كم/س)"),
        T("Reversed much further than asked ({0} m)", "Marche arrière bien plus longue que demandé ({0} m)", "رجوع إلى الخلف أبعد بكثير مما طُلب ({0} م)"),
        T("Minor faults cost nothing up to one per 1.5 km driven: {0} here.", "Les fautes légères ne coûtent rien jusqu'à une par 1,5 km parcouru : {0} ici.", "الأخطاء البسيطة لا تُحتسب حتى خطأ واحد لكل 1.5 كم: {0} هنا."),
        T("{0} eliminatory fault(s).", "{0} faute(s) éliminatoire(s).", "{0} خطأ (أخطاء) إقصائي."),
        T("{0}: two or more serious faults.", "{0} : deux fautes graves ou plus.", "{0}: خطآن جسيمان أو أكثر."),
        T("A score of {0}, under {1}.", "Un score de {0}, sous {1}.", "نتيجة {0}، أقل من {1}."),
        T("Follow the signs to {0}", "Suivez la direction de {0}", "اتبع الإشارات نحو {0}"),
        T("mirror checks when they were needed · {0} glances", "contrôles des rétroviseurs quand il le fallait · {0} coups d'œil", "مراقبة المرايا عند الحاجة · {0} نظرات"),
        T("average reaction to hazards · {0} hazards, {1} anticipated, slowest {2} s", "réaction moyenne aux dangers · {0} dangers, {1} anticipés, la plus lente {2} s", "متوسط رد الفعل على الأخطار · {0} أخطار، {1} متوقعة، أبطأ رد {2} ث"),
        T("emergency stop: reaction · stopped in {0} m", "arrêt d'urgence : réaction · arrêté en {0} m", "التوقف الاضطراري: رد الفعل · توقفت في {0} م"),
        T("independent driving · {0} turns off the route", "conduite autonome · {0} sorties de l'itinéraire", "سياقة مستقلة · {0} خروج عن المسار"),
    ];

    private static readonly Dictionary<string, (string Fr, string Ar)> Texts = new()
    {
        // The examiner's spoken instructions.
        ["In a moment I will ask you to stop as if a child had run out. When I say STOP, stop as quickly and safely as you can."] =
            ("Dans un instant je vais vous demander de vous arrêter comme si un enfant traversait. Quand je dis STOP, arrêtez-vous aussi vite et sûrement que possible.",
             "بعد قليل سأطلب منك التوقف كأن طفلاً عبر الطريق. عندما أقول قف، توقف بأسرع ما يمكن وبأمان."),
        ["STOP!"] = ("STOP !", "قف!"),
        ["Thank you. Move off again when you are ready."] = ("Merci. Repartez quand vous êtes prêt.", "شكراً. انطلق من جديد عندما تكون مستعداً."),
        ["Never mind the emergency stop for now. Carry on."] = ("Laissons l'arrêt d'urgence pour l'instant. Continuez.", "لنترك التوقف الاضطراري الآن. واصل."),
        ["Pull up on the right at a safe place, please."] = ("Arrêtez-vous à droite à un endroit sûr, s'il vous plaît.", "توقف على اليمين في مكان آمن من فضلك."),
        ["Never mind, carry on along the route."] = ("Ce n'est pas grave, continuez l'itinéraire.", "لا بأس، واصل على المسار."),
        ["Now turn the car round to face the other way, using forward and reverse gears. Take your time."] =
            ("Faites maintenant demi-tour pour repartir dans l'autre sens, en marche avant et arrière. Prenez votre temps.",
             "قم الآن بنصف دورة لتتجه في الاتجاه المعاكس، بالتقدم والرجوع إلى الخلف. خذ وقتك."),
        ["Now reverse in a straight line for about 10 metres, keeping close to the kerb."] =
            ("Reculez maintenant en ligne droite sur une dizaine de mètres, près du trottoir.", "ارجع الآن إلى الخلف في خط مستقيم نحو 10 أمتار، قريباً من الرصيف."),

        // Event titles.
        ["Signalled without checking the mirrors"] = ("Clignotant mis sans contrôler les rétroviseurs", "أشرت دون مراقبة المرايا"),
        ["Slowed down without checking the interior mirror"] = ("Ralenti sans contrôler le rétroviseur intérieur", "خففت السرعة دون مراقبة المرآة الداخلية"),
        ["Changed lanes without checking the mirrors"] = ("Changement de voie sans contrôler les rétroviseurs", "غيرت الممر دون مراقبة المرايا"),
        ["Pulled out without checking the mirrors"] = ("Déboîté sans contrôler les rétroviseurs", "خرجت دون مراقبة المرايا"),
        ["Moved off without checking the mirrors"] = ("Démarré sans contrôler les rétroviseurs", "انطلقت دون مراقبة المرايا"),
        ["Moved off without checking the blind spot"] = ("Démarré sans contrôler l'angle mort", "انطلقت دون مراقبة الزاوية الميتة"),
        ["Mirror, signal, manoeuvre"] = ("Rétroviseur, clignotant, manœuvre", "المرآة، الإشارة، المناورة"),
        ["Reacted quickly to a hazard"] = ("Réaction rapide à un danger", "رد فعل سريع أمام خطر"),
        ["Clean hill start"] = ("Démarrage en côte réussi", "انطلاق ناجح في المنحدر"),
        ["Left the planned route"] = ("Sortie de l'itinéraire prévu", "خروج عن المسار المحدد"),
        ["Changed lanes at the last moment before the junction"] = ("Changement de voie au dernier moment avant l'intersection", "تغيير الممر في آخر لحظة قبل التقاطع"),
        ["Independent driving"] = ("Conduite autonome", "سياقة مستقلة"),
        ["Directions again"] = ("Retour des indications", "عودة التوجيهات"),
        ["Lost the straight line while stopping"] = ("Trajectoire perdue pendant l'arrêt", "فقدت الخط المستقيم أثناء التوقف"),
        ["Locked the wheels in the emergency stop"] = ("Roues bloquées pendant l'arrêt d'urgence", "انغلقت العجلات في التوقف الاضطراري"),
        ["Emergency stop well done"] = ("Arrêt d'urgence réussi", "توقف اضطراري ناجح"),
        ["Did not stop when told to"] = ("Pas d'arrêt quand demandé", "لم تتوقف عندما طُلب منك"),
        ["Turned the car round"] = ("Demi-tour réussi", "نصف دورة ناجحة"),
        ["Did not look all round before a move"] = ("Pas de contrôle tout autour avant une manœuvre", "لم تنظر حولك قبل الحركة"),
        ["Mounted the kerb while turning round"] = ("Montée sur le trottoir pendant le demi-tour", "صعدت على الرصيف أثناء نصف الدورة"),
        ["Could not turn the car round"] = ("Demi-tour non réussi", "لم تنجح في نصف الدورة"),
        ["Mounted the kerb while reversing"] = ("Montée sur le trottoir en marche arrière", "صعدت على الرصيف أثناء الرجوع إلى الخلف"),
        ["Did not look behind while reversing"] = ("Pas de regard vers l'arrière en reculant", "لم تنظر إلى الخلف أثناء الرجوع"),
        ["Reversed in a straight line"] = ("Marche arrière en ligne droite réussie", "رجوع ناجح في خط مستقيم"),
        ["Did not complete the reverse"] = ("Marche arrière non terminée", "لم تكمل الرجوع إلى الخلف"),

        // The verdict and the debrief.
        ["Dangerous"] = ("Dangereux", "خطير"),
        ["Insufficient"] = ("Insuffisant", "غير كاف"),
        ["Needs work"] = ("À travailler", "يحتاج إلى عمل"),
        ["Acceptable"] = ("Acceptable", "مقبول"),
        ["Not assessed"] = ("Non évalué", "لم يُقيَّم"),
        ["Good"] = ("Bien", "جيد"),
        ["No remarks"] = ("Rien à signaler", "لا ملاحظات"),
        ["Observation"] = ("Observation", "الملاحظة"),
        ["Signalling"] = ("Signalisation des intentions", "الإشارة"),
        ["Speed and distances"] = ("Vitesse et distances", "السرعة والمسافات"),
        ["Position and lanes"] = ("Placement et voies", "التموضع والممرات"),
        ["Junctions and priorities"] = ("Intersections et priorités", "التقاطعات والأسبقيات"),
        ["Car control"] = ("Maîtrise du véhicule", "التحكم في المركبة"),
        ["Pedestrians and two-wheelers"] = ("Piétons et deux-roues", "الراجلون والدراجات"),
        ["Safety equipment"] = ("Équipements de sécurité", "تجهيزات السلامة"),
        ["Manoeuvres"] = ("Manœuvres", "المناورات"),
        ["To pass: reach the destination with no eliminatory fault, no line of the grid with two serious faults, and a score of at least 70."] =
            ("Pour réussir : atteindre la destination sans faute éliminatoire, sans ligne de la grille avec deux fautes graves, et avec un score d'au moins 70.",
             "للنجاح: الوصول إلى الوجهة دون خطأ إقصائي، ودون سطر في الشبكة به خطآن جسيمان، وبنتيجة 70 على الأقل."),
        ["hill starts without rolling back or stalling"] = ("démarrages en côte sans recul ni calage", "انطلاقات في المنحدر دون رجوع أو توقف المحرك"),
        ["examiner's manoeuvres done well"] = ("manœuvres de l'examinateur réussies", "مناورات الممتحن المنجزة جيداً"),
        ["Replay"] = ("Revoir le trajet", "إعادة العرض"),
        ["Top-down replay of your drive"] = ("Votre trajet revu du dessus", "إعادة عرض رحلتك من الأعلى"),
        ["Replay of your drive in 2.5D"] = ("Votre trajet revu en 2,5D", "إعادة عرض رحلتك بالأبعاد 2.5"),
        ["Top-down"] = ("Vue du dessus", "من الأعلى"),
        ["2.5D"] = ("2,5D", "2.5D"),
        ["Drag across the replay to turn it."] = ("Faites glisser sur la scène pour la faire tourner.", "اسحب أفقياً على المشهد لتدويره."),
        ["Play"] = ("Lecture", "تشغيل"),
        ["Replay position"] = ("Position dans le trajet", "الموضع في الإعادة"),
        ["Click a fault in the timeline to see the moment it happened."] = ("Cliquez sur une faute de la chronologie pour revoir ce moment.", "انقر على خطأ في التسلسل الزمني لمشاهدة لحظة وقوعه."),
        ["Look over left shoulder"] = ("Regarder par-dessus l'épaule gauche", "النظر فوق الكتف الأيسر"),
        ["Look over right shoulder"] = ("Regarder par-dessus l'épaule droite", "النظر فوق الكتف الأيمن"),
        ["Left mirror"] = ("Rétroviseur gauche", "المرآة اليسرى"),
        ["Interior mirror"] = ("Rétroviseur intérieur", "المرآة الداخلية"),
        ["Right mirror"] = ("Rétroviseur droit", "المرآة اليمنى"),
    };
}
