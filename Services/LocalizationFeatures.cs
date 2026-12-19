namespace ElDriving.Services;

/// <summary>French and Arabic for the theme, search, daily goal, exam-day mode, sign review, lesson sheets, drill links and the drive replay.</summary>
internal static class LocalizationFeatures
{
    public static string? Translate(string language, string source) =>
        Texts.TryGetValue(source, out var t) ? language switch { "fr" => t.Fr, "ar" => t.Ar, _ => null } : null;

    private static readonly Dictionary<string, (string Fr, string Ar)> Texts = new()
    {
        // ------------------------------------------------------------ theme
        ["Theme"] = ("Thème", "المظهر"),
        ["Same as this device"] = ("Comme cet appareil", "مثل هذا الجهاز"),
        ["Dark"] = ("Sombre", "داكن"),
        ["Light"] = ("Clair", "فاتح"),
        ["High contrast always uses the dark theme."] = ("Le contraste élevé utilise toujours le thème sombre.", "يستخدم التباين العالي دائماً المظهر الداكن."),
        ["The drive view stays dark in every theme."] = ("La vue de conduite reste sombre quel que soit le thème.", "تبقى شاشة القيادة داكنة في كل المظاهر."),

        // ------------------------------------------------------------ search
        ["Search"] = ("Rechercher", "بحث"),
        ["Search — ElDriving"] = ("Recherche — ElDriving", "بحث — ElDriving"),
        ["Learn · Search"] = ("Apprendre · Recherche", "التعلم · بحث"),
        ["Search the course"] = ("Rechercher dans le cours", "ابحث في الدروس"),
        ["Lessons, road signs and quiz questions, in your language or in English."] = ("Leçons, panneaux et questions, dans votre langue ou en anglais.", "الدروس وإشارات المرور وأسئلة الاختبار، بلغتك أو بالإنجليزية."),
        ["Try: roundabout, STOP, overtaking, fog…"] = ("Essayez : rond-point, STOP, dépassement, brouillard…", "جرّب: المدار، قف، التجاوز، الضباب…"),
        ["Popular:"] = ("Souvent cherché :", "الأكثر بحثاً:"),
        ["Nothing found for “{0}”."] = ("Aucun résultat pour « {0} ».", "لا توجد نتائج لـ «{0}»."),
        ["{0} results"] = ("{0} résultats", "{0} نتيجة"),
        ["Quiz: {0}"] = ("Quiz : {0}", "اختبار: {0}"),
        ["Show all {0}"] = ("Afficher les {0}", "عرض الكل ({0})"),
        ["Show the answer"] = ("Voir la réponse", "إظهار الجواب"),
        ["Hide the answer"] = ("Masquer la réponse", "إخفاء الجواب"),
        ["Questions"] = ("Questions", "الأسئلة"),
        ["Alcohol"] = ("Alcool", "الكحول"),
        ["Pedestrians"] = ("Piétons", "الراجلون"),

        // ------------------------------------------------------------ daily goal
        ["Daily goal"] = ("Objectif du jour", "هدف اليوم"),
        ["{0} questions answered today"] = ("{0} questions répondues aujourd'hui", "{0} سؤال أُجيب عنه اليوم"),
        ["Set a goal to keep a streak going."] = ("Fixez un objectif pour enchaîner les jours.", "حدّد هدفاً لتحافظ على سلسلة أيامك."),
        ["Goal reached for today ✓"] = ("Objectif atteint aujourd'hui ✓", "تحقق هدف اليوم ✓"),
        ["{0} of {1} questions today"] = ("{0} questions sur {1} aujourd'hui", "{0} من {1} سؤال اليوم"),
        ["{0}-day streak"] = ("{0} jours d'affilée", "{0} أيام متتالية"),
        ["answer today to keep it"] = ("répondez aujourd'hui pour la garder", "أجب اليوم للحفاظ عليها"),
        ["Reach the goal on several days in a row to build a streak."] = ("Atteignez l'objectif plusieurs jours de suite pour lancer une série.", "حقق الهدف عدة أيام متتالية لتبني سلسلة."),
        ["Practise now"] = ("S'entraîner maintenant", "تدرّب الآن"),
        ["Goal"] = ("Objectif", "الهدف"),
        ["Questions per day"] = ("Questions par jour", "أسئلة في اليوم"),
        ["{0} a day"] = ("{0} par jour", "{0} في اليوم"),

        // ------------------------------------------------------------ sign flashcards
        ["Due for review ({0})"] = ("À réviser ({0})", "للمراجعة ({0})"),
        ["Due for review"] = ("À réviser", "للمراجعة"),
        ["Say what each sign means, then tap it. Mark the ones you did not know: they come back after 1, 3, 7 and 14 days, with your missed questions."] =
            ("Dites ce que signifie chaque panneau, puis touchez-le. Marquez ceux que vous ne connaissiez pas : ils reviennent après 1, 3, 7 et 14 jours, avec vos questions manquées.",
             "قل معنى كل إشارة ثم المسها. علّم التي لم تعرفها: ستعود بعد 1 و3 و7 و14 يوماً مع أسئلتك الخاطئة."),
        ["No sign is due for review today."] = ("Aucun panneau à réviser aujourd'hui.", "لا توجد إشارة للمراجعة اليوم."),
        ["I knew it"] = ("Je savais", "كنت أعرفها"),
        ["Marked as known"] = ("Marqué comme connu", "عُلّمت كمعروفة"),
        ["Added to your review"] = ("Ajouté à vos révisions", "أضيفت إلى مراجعتك"),

        // ------------------------------------------------------------ exam-day screen
        ["Exam-day screen"] = ("Écran du jour de l'examen", "شاشة يوم الامتحان"),
        ["Full screen, one large picture per question, an answer keypad and a clock, as at the exam centre. Your keyboard works too."] =
            ("Plein écran, une grande image par question, un clavier de réponses et un chronomètre, comme au centre d'examen. Votre clavier fonctionne aussi.",
             "ملء الشاشة، صورة كبيرة لكل سؤال، لوحة أجوبة وساعة، كما في مركز الامتحان. تعمل لوحة مفاتيحك أيضاً."),
        ["{0} seconds left"] = ("{0} secondes restantes", "بقيت {0} ثانية"),
        ["Leave the exam"] = ("Quitter l'examen", "مغادرة الامتحان"),
        ["Answer {0}"] = ("Réponse {0}", "الجواب {0}"),
        ["Clear"] = ("Effacer", "مسح"),
        ["Confirm"] = ("Valider", "تأكيد"),
        ["Keys: 1–4 to choose, one or several answers · Backspace to clear · Enter to confirm. There is no going back to a confirmed answer."] =
            ("Touches : 1–4 pour choisir, une ou plusieurs réponses · Retour arrière pour effacer · Entrée pour valider. Une réponse validée ne peut plus être changée.",
             "المفاتيح: 1–4 للاختيار، جواب واحد أو أكثر · مفتاح الحذف للمسح · Enter للتأكيد. لا يمكن تغيير جواب بعد تأكيده."),
        ["Leave the exam?"] = ("Quitter l'examen ?", "مغادرة الامتحان؟"),
        ["This attempt will not be scored."] = ("Cette tentative ne sera pas notée.", "لن تُحتسب هذه المحاولة."),
        ["Leave"] = ("Quitter", "مغادرة"),
        ["Keep going"] = ("Continuer", "متابعة"),

        // ------------------------------------------------------------ lesson sheets
        ["Print summary sheet"] = ("Imprimer la fiche résumé", "طباعة ورقة الملخص"),

        // ------------------------------------------------------------ weak topics and drills
        ["Drive it: {0}"] = ("Sur la route : {0}", "على الطريق: {0}"),
        ["On the road"] = ("Sur la route", "على الطريق"),
        ["This topic needs work: practise it on the road"] = ("Ce thème est à travailler : entraînez-vous sur la route", "هذا الموضوع يحتاج إلى عمل: تدرّب عليه على الطريق"),
        ["Suggested for you"] = ("Suggérés pour vous", "مقترحة لك"),
        ["Topics where your quiz answers are weakest. Seeing the rule on the road helps it stick."] =
            ("Les thèmes où vos réponses sont les plus faibles. Voir la règle sur la route aide à la retenir.",
             "المواضيع التي كانت أجوبتك فيها أضعف. رؤية القاعدة على الطريق تساعد على تذكرها."),
        ["{0}: {1}% right in quizzes"] = ("{0} : {1} % de bonnes réponses aux quiz", "{0}: {1}٪ أجوبة صحيحة في الاختبارات"),
        ["Revise the rule"] = ("Revoir la règle", "راجع القاعدة"),
        ["Your quiz answers on “{0}”: {1}% right."] = ("Vos réponses sur « {0} » : {1} % de bonnes réponses.", "أجوبتك عن «{0}»: {1}٪ صحيحة."),
        ["You haven't answered many questions on “{0}” yet."] = ("Vous n'avez pas encore répondu à beaucoup de questions sur « {0} ».", "لم تجب بعد عن أسئلة كثيرة حول «{0}»."),
        ["Knowing the rule cold makes the decision on the road quicker."] = ("Connaître la règle par cœur rend la décision plus rapide sur la route.", "معرفة القاعدة جيداً تجعل القرار على الطريق أسرع."),
    };
}
