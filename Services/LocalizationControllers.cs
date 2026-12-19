namespace ElDriving.Services;

/// <summary>French and Arabic for the steering wheel set-up and the VR headset.</summary>
internal static class LocalizationControllers
{
    public static string? Translate(string language, string source)
    {
        if (language is not ("fr" or "ar") || !Texts.TryGetValue(source, out var t)) return null;
        return language == "fr" ? t.Fr : t.Ar;
    }

    private static readonly Dictionary<string, (string Fr, string Ar)> Texts = new()
    {
        ["Keyboard, steering wheel and VR · saved on this device"] = ("Clavier, volant et réalité virtuelle · enregistrés sur cet appareil", "لوحة المفاتيح والمقود والواقع الافتراضي · تُحفظ على هذا الجهاز"),
        ["VR headset: press VR during the drive. Check the mirrors and over your shoulders by turning your head; O or the right stick click recentres the view. Without a wheel, the hand controllers drive: left stick steers, the triggers are the pedals."] =
            ("Casque de réalité virtuelle : appuyez sur VR pendant la conduite. Contrôlez les rétroviseurs et les angles morts en tournant la tête ; O ou le clic du stick droit recentre la vue. Sans volant, les manettes conduisent : le stick gauche dirige, les gâchettes sont les pédales.",
             "خوذة الواقع الافتراضي: اضغط VR أثناء القيادة. راقب المرايا وما فوق كتفيك بتحريك رأسك؛ الحرف O أو ضغط العصا اليمنى يعيد توسيط الرؤية. بدون مقود، تقود يدا التحكم: العصا اليسرى للتوجيه، والزنادان هما الدواستان."),
        ["Recentre VR view"] = ("Recentrer la vue VR", "إعادة توسيط رؤية الواقع الافتراضي"),
        ["View in a VR headset"] = ("Voir dans un casque de réalité virtuelle", "العرض في خوذة الواقع الافتراضي"),
        ["VR"] = ("VR", "VR"),

        ["Steering wheel and pedals"] = ("Volant et pédales", "المقود والدواسات"),
        ["Plug the wheel in and press one of its buttons: browsers only show a controller to the page after that. Then set up each control by moving it."] =
            ("Branchez le volant et appuyez sur l'un de ses boutons : le navigateur ne montre une manette à la page qu'après cela. Réglez ensuite chaque commande en l'actionnant.",
             "صِل المقود واضغط أحد أزراره: لا يُظهر المتصفح يد التحكم للصفحة إلا بعد ذلك. ثم اضبط كل أداة تحكم بتحريكها."),
        ["Browsers send no force feedback to a wheel: turn on the centring spring in the wheel's own software."] =
            ("Les navigateurs n'envoient pas de retour de force au volant : activez le ressort de centrage dans le logiciel du volant.",
             "لا ترسل المتصفحات ردّ القوة إلى المقود: فعّل نابض التوسيط في برنامج المقود نفسه."),
        ["No wheel or controller seen yet."] = ("Aucun volant ni manette détecté pour l'instant.", "لم يُكتشف أي مقود أو يد تحكم بعد."),
        ["Seen now: {0}"] = ("Détecté : {0}", "المكتشف الآن: {0}"),
        ["Wheel and pedals"] = ("Volant et pédales", "المقود والدواسات"),
        ["Brake pedal"] = ("Pédale de frein", "دواسة الفرامل"),
        ["Clutch pedal (optional)"] = ("Pédale d'embrayage (facultative)", "دواسة القابض (اختيارية)"),
        ["Wheel turn for full lock"] = ("Rotation du volant pour le braquage maximal", "دوران المقود للانعطاف الكامل"),
        ["H-pattern shifter (optional)"] = ("Levier de vitesses en H (facultatif)", "ذراع السرعات على شكل H (اختياري)"),
        ["Wheel buttons"] = ("Boutons du volant", "أزرار المقود"),
        ["Set up"] = ("Régler", "ضبط"),
        ["Set up {0}"] = ("Régler : {0}", "ضبط: {0}"),
        ["Clear {0}"] = ("Effacer : {0}", "مسح: {0}"),
        ["Waiting…"] = ("En attente…", "في الانتظار…"),
        ["Axis {0}"] = ("Axe {0}", "المحور {0}"),
        ["Button {0}"] = ("Bouton {0}", "الزر {0}"),
        ["unplugged"] = ("débranché", "غير موصول"),
        ["Shifter gear {0}"] = ("Levier : rapport {0}", "الذراع: السرعة {0}"),
        ["Shifter reverse"] = ("Levier : marche arrière", "الذراع: الرجوع إلى الخلف"),
        ["Reset wheel"] = ("Réinitialiser le volant", "إعادة ضبط المقود"),
        ["Hold the wheel straight, then turn it all the way to the right."] = ("Tenez le volant droit, puis tournez-le à fond vers la droite.", "أمسك المقود مستقيمًا، ثم أدره إلى أقصى اليمين."),
        ["Press the accelerator all the way down, then let it go."] = ("Enfoncez l'accélérateur à fond, puis relâchez-le.", "اضغط دواسة الوقود حتى النهاية، ثم اتركها."),
        ["Press the brake pedal all the way down, then let it go."] = ("Enfoncez la pédale de frein à fond, puis relâchez-la.", "اضغط دواسة الفرامل حتى النهاية، ثم اتركها."),
        ["Press the clutch pedal all the way down, then let it go."] = ("Enfoncez la pédale d'embrayage à fond, puis relâchez-la.", "اضغط دواسة القابض حتى النهاية، ثم اتركها."),
        ["Press the button for {0} on the wheel."] = ("Appuyez sur le bouton du volant pour : {0}.", "اضغط زر المقود الخاص بـ: {0}."),
        ["Put the shifter in gear {0}."] = ("Engagez le levier sur le rapport {0}.", "ضع الذراع على السرعة {0}."),
        ["Put the shifter in reverse."] = ("Engagez le levier en marche arrière.", "ضع الذراع على الرجوع إلى الخلف."),
        ["{0} set."] = ("{0} : réglé.", "{0}: تم الضبط."),
        ["Nothing moved within 20 seconds. Try again."] = ("Rien n'a bougé en 20 secondes. Réessayez.", "لم يتحرك شيء خلال 20 ثانية. حاول مرة أخرى."),
        ["That button already works {0}."] = ("Ce bouton sert déjà à : {0}.", "هذا الزر مخصص من قبل لـ: {0}."),
        ["The device was unplugged."] = ("L'appareil a été débranché.", "فُصل الجهاز."),
        ["Set-up cancelled."] = ("Réglage annulé.", "أُلغي الضبط."),
        ["Steering wheel set-up cleared."] = ("Réglages du volant effacés.", "مُسحت إعدادات المقود.")
    };
}
