using System.Text.RegularExpressions;

namespace ElDriving.Services;

// Simulator messages built with numbers or words in them ("Speeding: 74 km/h in a 60 km/h zone"). Each template gives the
// English with {0}, {1}… and its French and Arabic; the values are copied across, and words among them are translated too.
internal static partial class LocalizationDrive
{
    private sealed record Template(Regex Match, string Fr, string Ar, IReadOnlyDictionary<string, (string Fr, string Ar)>? Words);

    private static readonly Dictionary<string, (string Fr, string Ar)> Side = new()
    {
        ["left"] = ("à gauche", "يساراً"), ["right"] = ("à droite", "يميناً"),
    };

    private static Template T(string en, string fr, string ar, Dictionary<string, (string Fr, string Ar)>? words = null) =>
        new(new Regex("^" + Regex.Replace(Regex.Escape(en), @"\\\{\d\}|\{\d\}", "(.+?)") + "$", RegexOptions.CultureInvariant), fr, ar, words);

    private static readonly Template[] Templates =
    [
        T("Stage reached: {0}", "Étape atteinte : {0}", "تم بلوغ المرحلة: {0}"),
        T("Next: {0}.", "Ensuite : {0}.", "التالي: {0}."),
        T("Entered the roundabout too fast ({0} km/h)", "Entrée trop rapide dans le rond-point ({0} km/h)", "دخلت المدار بسرعة مفرطة ({0} كم/س)"),
        T("Took the bend too fast ({0} km/h)", "Virage pris trop vite ({0} km/h)", "أخذت المنعرج بسرعة مفرطة ({0} كم/س)"),
        T("A STOP sign means a complete stop at the line — wheels no longer turning — then giving way to all traffic. Your lowest speed was {0} km/h.",
          "Un STOP impose l'arrêt complet à la ligne — roues immobiles — puis de céder le passage à tous. Votre vitesse la plus basse était de {0} km/h.",
          "علامة قف تفرض الوقوف التام عند الخط، والعجلات متوقفة، ثم إعطاء الأسبقية للجميع. أدنى سرعة لك كانت {0} كم/س."),
        T("No {0} turn signal", "Pas de clignotant {0}", "لم تشر {0}", Side),
        T("Speeding: {0} km/h in a {1} km/h zone", "Excès de vitesse : {0} km/h dans une zone à {1} km/h", "إفراط في السرعة: {0} كم/س في منطقة محددة في {1} كم/س"),
        T("Over 3.5 t, your limit is {0} km/h outside towns and {1} km/h on the motorway, below the limit for cars.",
          "Au-delà de 3,5 t, votre limite est de {0} km/h hors agglomération et de {1} km/h sur autoroute, en dessous de celle des voitures.",
          "فوق 3.5 أطنان حدك {0} كم/س خارج المدن و{1} كم/س على الطريق السيار، أقل من حد السيارات."),
        T("The limit on the motorway is {0} km/h.", "La limite sur autoroute est de {0} km/h.", "السرعة القصوى على الطريق السيار {0} كم/س."),
        T("The limit here is {0} km/h. On mountain roads, also adapt your speed to the bends and the slope.",
          "La limite ici est de {0} km/h. En montagne, adaptez aussi votre vitesse aux virages et à la pente.",
          "السرعة القصوى هنا {0} كم/س. في الطرق الجبلية كيف سرعتك أيضاً مع المنعرجات والانحدار."),
        T("The limit here is {0} km/h (100 km/h is the default outside built-up areas).",
          "La limite ici est de {0} km/h (100 km/h par défaut hors agglomération).",
          "السرعة القصوى هنا {0} كم/س (100 كم/س هي القاعدة خارج التجمعات العمرانية)."),
        T("The limit here is {0} km/h (60 km/h is the default inside built-up areas in Morocco).",
          "La limite ici est de {0} km/h (60 km/h par défaut en agglomération au Maroc).",
          "السرعة القصوى هنا {0} كم/س (60 كم/س هي القاعدة داخل التجمعات العمرانية في المغرب)."),
        T("You were {0} m behind at {1} km/h — under one second. Keep a distance that lets you stop if they brake suddenly (two seconds as a rule of thumb).",
          "Vous étiez à {0} m derrière à {1} km/h — moins d'une seconde. Gardez une distance qui vous permet de vous arrêter s'il freine brusquement (deux secondes en règle pratique).",
          "كنت على بعد {0} م خلفه بسرعة {1} كم/س، أي أقل من ثانية. حافظ على مسافة تسمح لك بالتوقف إذا فرمل فجأة (ثانيتان كقاعدة عملية)."),
        T("Did not slow down for the animals ({0} km/h)", "Pas de ralentissement pour les animaux ({0} km/h)", "لم تخفف السرعة من أجل الحيوانات ({0} كم/س)"),
        T("Did not look {0} before entering the junction", "Pas de regard {0} avant d'entrer dans l'intersection", "لم تنظر {0} قبل دخول التقاطع", new()
        {
            ["left, along the ring"] = ("à gauche, le long de l'anneau", "يساراً على طول المدار"), ["left and right"] = ("à gauche et à droite", "يساراً ويميناً"),
            ["left"] = ("à gauche", "يساراً"), ["right"] = ("à droite", "يميناً"),
        }),
        T("Approached the junction too fast ({0} km/h at 10 m)", "Arrivée trop rapide à l'intersection ({0} km/h à 10 m)", "اقتربت من التقاطع بسرعة مفرطة ({0} كم/س على بعد 10 م)"),
        T("Stopped {0} m before the STOP line, then rolled over it", "Arrêt à {0} m avant la ligne du STOP, puis franchissement sans arrêt", "وقفت على بعد {0} م قبل خط قف ثم تجاوزته دون وقوف"),
        T("Misleading signal: indicated {0}, turned {1}", "Clignotant trompeur : signalé {0}, tourné {1}", "إشارة مضللة: أشرت {0} وانعطفت {1}", Side),
        T("Misleading signal: indicated {0} but went straight on", "Clignotant trompeur : signalé {0} mais continué tout droit", "إشارة مضللة: أشرت {0} لكنك واصلت مباشرة", Side),
        T("Signalled too late ({0} s before turning)", "Clignotant trop tardif ({0} s avant de tourner)", "أشرت متأخراً ({0} ث قبل الانعطاف)"),
        T("Braked harshly with nothing in the way ({0} m/s²)", "Freinage brusque sans obstacle ({0} m/s²)", "فرملة عنيفة دون عائق ({0} م/ث²)"),
        T("Took the turn too fast ({0} g, {1} km/h)", "Virage pris trop vite ({0} g, {1} km/h)", "انعطفت بسرعة مفرطة ({0} g، {1} كم/س)"),
        T("Stopped too close behind the car in front ({0} m)", "Arrêt trop près de la voiture de devant ({0} m)", "وقفت قريباً جداً من السيارة الأمامية ({0} م)"),
        T("Gap too short for the conditions at {0} km/h ({1} s)", "Distance trop courte pour les conditions à {0} km/h ({1} s)", "مسافة قصيرة جداً بالنسبة للظروف بسرعة {0} كم/س ({1} ث)"),
        T("Gap under two seconds at {0} km/h ({1} s)", "Distance inférieure à deux secondes à {0} km/h ({1} s)", "مسافة أقل من ثانيتين بسرعة {0} كم/س ({1} ث)"),
        T("Did not slow for the pedestrian waiting at the crossing ({0} km/h)", "Pas de ralentissement pour le piéton qui attendait au passage ({0} km/h)", "لم تخفف من أجل الراجل المنتظر عند الممر ({0} كم/س)"),
        T("Driving too slowly for the road ({0} km/h, limit {1})", "Conduite trop lente pour la route ({0} km/h, limite {1})", "سياقة بطيئة جداً بالنسبة للطريق ({0} كم/س، الحد {1})"),
        T("Changed lanes without checking the {0} blind spot", "Changement de voie sans contrôle de l'angle mort {0}", "غيرت المسار دون مراقبة الزاوية الميتة {0}", new()
        {
            ["left"] = ("gauche", "اليسرى"), ["right"] = ("droit", "اليمنى"),
        }),
        T("Passed the {0} too close ({1} m)", "Dépassement trop près {0} ({1} m)", "تجاوزت {0} عن قرب شديد ({1} م)", new()
        {
            ["scooter"] = ("du scooter", "الدراجة"), ["motorcycle"] = ("de la moto", "الدراجة النارية"), ["cart"] = ("de la charrette", "العربة"),
        }),
        T("Passed too close ({0} m to the side)", "Passage trop près ({0} m sur le côté)", "مررت عن قرب شديد ({0} م جانبياً)"),
        T("Passed a stopped vehicle without slowing down ({0} km/h)", "Passage d'un véhicule arrêté sans ralentir ({0} km/h)", "مررت بمركبة متوقفة دون تخفيف ({0} كم/س)"),
        T("Stopped {0} m from a junction (minimum {1} m)", "Arrêt à {0} m d'une intersection (minimum {1} m)", "توقفت على بعد {0} م من تقاطع (الحد الأدنى {1} م)"),
        T("Joined the motorway too slowly ({0} km/h)", "Insertion trop lente sur l'autoroute ({0} km/h)", "اندمجت في الطريق السيار ببطء شديد ({0} كم/س)"),
        T("You changed direction {0} times. Prepare your approach so a couple of moves are enough.",
          "Vous avez changé de sens {0} fois. Préparez votre approche pour que deux manœuvres suffisent.",
          "غيرت الاتجاه {0} مرات. هيئ اقترابك لتكفيك مناورتان."),
        T("Inside the space, straight, in {0} move(s). Handbrake on.", "Dans la place, droit, en {0} manœuvre(s). Frein à main serré.", "داخل المكان ومستقيماً في {0} مناورة. فرامل اليد مشدودة."),
        T("You reached the destination and parked after {0} m in {1}.", "Vous avez atteint la destination et vous êtes garé après {0} m en {1}.", "وصلت إلى الوجهة وركنت بعد {0} م في {1}."),
        T("You reached the destination after {0} m in {1}.", "Vous avez atteint la destination après {0} m en {1}.", "وصلت إلى الوجهة بعد {0} م في {1}."),
        T("In {0} m, turn {1} into the car park (P)", "Dans {0} m, tournez {1} vers le parking (P)", "بعد {0} م انعطف {1} نحو الموقف (P)", Side),
        T("Turn {0} into the car park", "Tournez {0} vers le parking", "انعطف {0} نحو الموقف", Side),
        T("Park in the green bay ({0} m) — nose in or reversing", "Garez-vous dans la place verte ({0} m) — en marche avant ou arrière", "اركن في المكان الأخضر ({0} م) بالتقدم أو بالرجوع"),
        T("Parallel park in the space on your right in {0} m (signal right)", "Garez-vous en créneau dans la place à droite dans {0} m (clignotant à droite)", "اركن بشكل موازٍ في المكان على يمينك بعد {0} م (أشر يميناً)"),
        T("Too fast for the visibility ({0} km/h in {1}, about {2} m visible)", "Trop vite pour la visibilité ({0} km/h dans {1}, environ {2} m de visibilité)", "سرعة مفرطة بالنسبة للرؤية ({0} كم/س في {1}، نحو {2} م مرئية)", new()
        {
            ["fog"] = ("le brouillard", "الضباب"), ["sand wind"] = ("le vent de sable", "الريح الرملية"), ["rain"] = ("la pluie", "المطر"),
        }),
        T("At {0} km/h you need about {1} m to stop on this road, but you can only see about {2} m. Slow down until you could stop within the distance you can see.",
          "À {0} km/h, il vous faut environ {1} m pour vous arrêter sur cette route, mais vous ne voyez qu'à environ {2} m. Ralentissez jusqu'à pouvoir vous arrêter dans la distance visible.",
          "بسرعة {0} كم/س تحتاج نحو {1} م للتوقف على هذه الطريق، لكنك لا ترى إلا نحو {2} م. خفف حتى تستطيع التوقف ضمن المسافة المرئية."),
        T("Too fast for a flooded road ({0} km/h)", "Trop vite sur une route inondée ({0} km/h)", "سرعة مفرطة على طريق مغمورة ({0} كم/س)"),
        T("Mountain village of {0}", "Village de montagne de {0}", "قرية {0} الجبلية"),
        T("Village of {0}", "Village de {0}", "قرية {0}"),
        T("Town of {0}", "Ville de {0}", "مدينة {0}"),
    ];

    private static string? FromTemplate(string language, string source)
    {
        foreach (var t in Templates.Concat(MoreTemplates).Concat(RoadsideTemplates))
        {
            var m = t.Match.Match(source);
            if (!m.Success) continue;
            var text = language == "fr" ? t.Fr : t.Ar;
            for (int i = 1; i < m.Groups.Count; i++)
            {
                var value = m.Groups[i].Value;
                if (t.Words is not null && t.Words.TryGetValue(value, out var w)) value = language == "fr" ? w.Fr : w.Ar;
                text = text.Replace("{" + (i - 1) + "}", value);
            }
            return text;
        }
        return null;
    }
}
