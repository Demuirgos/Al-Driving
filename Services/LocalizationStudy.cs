namespace ElDriving.Services;

/// <summary>French and Arabic for the study pages: licence categories, the exam, review, backups and the sign families.</summary>
internal static class LocalizationStudy
{
    public static string? Translate(string language, string source) =>
        Texts.TryGetValue(source, out var t) ? language switch { "fr" => t.Fr, "ar" => t.Ar, _ => null } : null;

    private static readonly Dictionary<string, (string Fr, string Ar)> Texts = new()
    {
        // ------------------------------------------------------------ licence categories
        ["Licence category"] = ("Catégorie de permis", "صنف الرخصة"),
        ["Licence"] = ("Permis", "الرخصة"),
        ["Cars (B)"] = ("Voitures (B)", "السيارات (ب)"),
        ["Motorcycles (A1, A)"] = ("Motocyclettes (A1, A)", "الدراجات النارية (أ1، أ)"),
        ["Goods vehicles (C)"] = ("Poids lourds de marchandises (C)", "مركبات نقل البضائع (ج)"),
        ["Buses and coaches (D)"] = ("Autobus et autocars (D)", "الحافلات (د)"),
        ["These lessons cover category B. Choose another category to add the lessons of its vehicle."] =
            ("Ces leçons couvrent la catégorie B. Choisissez une autre catégorie pour ajouter les leçons propres à son véhicule.",
             "تغطي هذه الدروس الصنف ب. اختر صنفاً آخر لإضافة الدروس الخاصة بمركبته."),
        ["Road rules"] = ("Règles de circulation", "قواعد السير"),

        // ------------------------------------------------------------ quiz and exam
        ["{0} correct"] = ("{0} bonnes réponses", "{0} أجوبة صحيحة"),
        ["Confirm and continue"] = ("Valider et continuer", "تأكيد ومتابعة"),
        ["Confirm and finish"] = ("Valider et terminer", "تأكيد وإنهاء"),
        ["Choose an answer."] = ("Choisissez une réponse.", "اختر جواباً."),
        ["Choose one or more answers."] = ("Choisissez une ou plusieurs réponses.", "اختر جواباً واحداً أو أكثر."),
        ["Check my answer"] = ("Vérifier ma réponse", "تحقق من جوابي"),
        ["Several answers are right: choose them all."] = ("Plusieurs réponses sont justes : choisissez-les toutes.", "عدة أجوبة صحيحة: اخترها كلها."),
        ["You can still change your answer before you confirm it."] = ("Vous pouvez encore changer de réponse avant de valider.", "ما زال بإمكانك تغيير جوابك قبل تأكيده."),
        ["Picture of the situation in the question"] = ("Image de la situation de la question", "صورة الموقف المطروح في السؤال"),
        ["pass mark {0} / {1}"] = ("réussite à {0} / {1}", "النجاح بـ {0} / {1}"),
        ["pass mark {0}%"] = ("réussite à {0} %", "النجاح بـ {0}٪"),
        ["{0} seconds"] = ("{0} secondes", "{0} ثانية"),
        ["Time per question"] = ("Temps par question", "الوقت لكل سؤال"),
        ["NARSA publishes the number of questions and the pass mark, but not the time limit: ask your driving school which pace to expect. The balance of topics is this app's own."] =
            ("La NARSA publie le nombre de questions et le seuil de réussite, mais pas la durée : demandez à votre auto-école le rythme à prévoir. La répartition des thèmes est propre à cette application.",
             "تنشر الوكالة الوطنية للسلامة الطرقية عدد الأسئلة وعتبة النجاح دون المدة: اسأل مدرسة السياقة عن الإيقاع المتوقع. توزيع المواضيع خاص بهذا التطبيق."),
        ["You drive the car in the green ring; letters name the others and white arrows show where they are going."] =
            ("Vous conduisez la voiture dans l'anneau vert ; des lettres désignent les autres et des flèches blanches montrent où ils vont.",
             "أنت تقود السيارة داخل الحلقة الخضراء؛ الحروف تسمي الآخرين والأسهم البيضاء تبين وجهتهم."),
        ["Road sign"] = ("Panneau", "إشارة طرقية"),
        ["Not passed"] = ("Non réussi", "لم ينجح"),
        ["Take a mock exam"] = ("Passer un examen blanc", "اجتياز امتحان تجريبي"),
        ["Loading…"] = ("Chargement…", "جارٍ التحميل…"),

        // ------------------------------------------------------------ home
        ["Studied ✓"] = ("Étudiée ✓", "تمت دراسته ✓"),
        ["Up next"] = ("À suivre", "التالي"),
        ["best mock exam"] = ("meilleur examen blanc", "أفضل امتحان تجريبي"),
        ["Each lesson ends with a quiz that explains every answer. The mock exam draws {0} questions; {1} are needed to pass."] =
            ("Chaque leçon se termine par un quiz qui explique chaque réponse. L'examen blanc tire {0} questions ; il en faut {1} pour réussir.",
             "ينتهي كل درس باختبار يشرح كل جواب. يضم الامتحان التجريبي {0} سؤالاً ويلزم {1} للنجاح."),

        // ------------------------------------------------------------ review
        ["Missed questions come back at growing intervals: after 1, 3, 7 and 14 days. One more right answer after that and they leave the list; a mistake starts them again."] =
            ("Les questions manquées reviennent à intervalles croissants : après 1, 3, 7 et 14 jours. Une bonne réponse de plus et elles quittent la liste ; une erreur les fait repartir de zéro.",
             "تعود الأسئلة الخاطئة على فترات متزايدة: بعد 1 و3 و7 و14 يوماً. بجواب صحيح آخر بعد ذلك تغادر القائمة، والخطأ يعيدها إلى البداية."),
        ["{0} waiting for a later day. Next review: {1}."] = ("{0} en attente d'un autre jour. Prochaine révision : {1}.", "{0} في انتظار يوم لاحق. المراجعة القادمة: {1}."),
        ["{0} more are waiting for a later day."] = ("{0} autres attendent un autre jour.", "{0} أخرى تنتظر يوماً لاحقاً."),
        ["Done for today. These questions will come back in a few days."] = ("Terminé pour aujourd'hui. Ces questions reviendront dans quelques jours.", "انتهيت لهذا اليوم. ستعود هذه الأسئلة بعد أيام."),

        // ------------------------------------------------------------ backup
        ["Your progress is stored only in this browser. Clearing the browser's data erases it: download a backup to keep it or to move it to another device."] =
            ("Votre progression n'est enregistrée que dans ce navigateur. Effacer ses données la supprime : téléchargez une sauvegarde pour la garder ou la transférer sur un autre appareil.",
             "يُحفظ تقدمك في هذا المتصفح فقط، ومسح بياناته يمحوه: حمّل نسخة احتياطية للاحتفاظ به أو نقله إلى جهاز آخر."),
        ["Download a backup"] = ("Télécharger une sauvegarde", "تحميل نسخة احتياطية"),
        ["Restore a backup…"] = ("Restaurer une sauvegarde…", "استرجاع نسخة احتياطية…"),
        ["Erase my progress…"] = ("Effacer ma progression…", "مسح تقدمي…"),
        ["Backup of {0}"] = ("Sauvegarde du {0}", "نسخة احتياطية بتاريخ {0}"),
        ["{0} lessons read, {1} mock exams, {2} drives. Restoring it replaces the progress of this browser."] =
            ("{0} leçons lues, {1} examens blancs, {2} conduites. La restaurer remplace la progression de ce navigateur.",
             "{0} دروس مقروءة، {1} امتحانات تجريبية، {2} جولات سياقة. استرجاعها يعوض التقدم المحفوظ في هذا المتصفح."),
        ["Replace my progress"] = ("Remplacer ma progression", "تعويض تقدمي"),
        ["Erase all progress in this browser?"] = ("Effacer toute la progression de ce navigateur ?", "مسح كل التقدم في هذا المتصفح؟"),
        ["Lessons read, quiz and exam results, drives, saved items and notes will be lost. This cannot be undone without a backup."] =
            ("Leçons lues, résultats des quiz et des examens, conduites, favoris et notes seront perdus. Impossible de revenir en arrière sans sauvegarde.",
             "ستضيع الدروس المقروءة ونتائج الاختبارات والامتحانات وجولات السياقة والعناصر المحفوظة والملاحظات، ولا يمكن التراجع دون نسخة احتياطية."),
        ["Main beam headlights"] = ("Feux de route", "أضواء الطريق"),
        ["Hazard warning lights"] = ("Feux de détresse", "أضواء الاستغاثة"),
        ["Erase everything"] = ("Tout effacer", "مسح الكل"),
        ["Backup downloaded."] = ("Sauvegarde téléchargée.", "تم تحميل النسخة الاحتياطية."),
        ["The backup could not be downloaded."] = ("La sauvegarde n'a pas pu être téléchargée.", "تعذر تحميل النسخة الاحتياطية."),
        ["This file is not an ElDriving backup. Nothing was changed."] = ("Ce fichier n'est pas une sauvegarde ElDriving. Rien n'a été modifié.", "هذا الملف ليس نسخة احتياطية من ElDriving. لم يتغير شيء."),
        ["Backup restored."] = ("Sauvegarde restaurée.", "تم استرجاع النسخة الاحتياطية."),
        ["This browser did not allow the change to be saved."] = ("Ce navigateur n'a pas permis d'enregistrer la modification.", "لم يسمح هذا المتصفح بحفظ التغيير."),
        ["Progress erased."] = ("Progression effacée.", "تم مسح التقدم."),

        // ------------------------------------------------------------ sign families
        ["Direction"] = ("Direction", "الاتجاه"),
        ["Panels"] = ("Panonceaux", "اللويحات"),
        ["Markings"] = ("Marquage au sol", "علامات الطريق"),
        ["Temporary"] = ("Temporaires", "مؤقتة"),
    };
}
