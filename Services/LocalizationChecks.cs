namespace ElDriving.Services;

/// <summary>French and Arabic for sharing a drive (/replay, the debrief's share bar).</summary>
internal static class LocalizationChecks
{
    public static string? Translate(string language, string source) =>
        Texts.TryGetValue(source, out var t) ? language switch { "fr" => t.Fr, "ar" => t.Ar, _ => null } : null;

    private static readonly Dictionary<string, (string Fr, string Ar)> Texts = new()
    {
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
