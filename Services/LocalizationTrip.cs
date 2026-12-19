namespace ElDriving.Services;

/// <summary>French and Arabic for the trip (Pages/TripPage.razor, Simulation/Trip.cs).</summary>
internal static class LocalizationTrip
{
    public static string? Translate(string language, string source) =>
        Texts.TryGetValue(source, out var t) ? language switch { "fr" => t.Fr, "ar" => t.Ar, _ => null } : null;

    private static readonly Dictionary<string, (string Fr, string Ar)> Texts = new()
    {
        // ------------------------------------------------------------ the stretches of road (Trip.Legs)
        ["Dar Lbida"] = ("Dar Lbida", "دار لبيضا"),
        ["The motorway"] = ("L'autoroute", "الطريق السيار"),
        ["The countryside"] = ("La campagne", "البادية"),
        ["The mountain pass"] = ("Le col de montagne", "الممر الجبلي"),
        ["Back to town"] = ("Retour en ville", "العودة إلى المدينة"),
        ["Dar Lbida, back in town"] = ("Dar Lbida, de retour en ville", "دار لبيضا، العودة إلى المدينة"),

        // ------------------------------------------------------------ the setup page
        ["The trip"] = ("Le voyage", "الرحلة"),
        ["Every exam situation, on one road trip"] = ("Toutes les situations de l'examen, en un seul voyage", "كل مواقف الامتحان في رحلة واحدة"),
        ["A car drives itself out of Dar Lbida, along the motorway, through the countryside and over the mountains, then back into town. You watch from above. Every couple of minutes it meets a situation from the exam: everything stops and you choose what the driver does."] =
            ("Une voiture quitte seule Dar Lbida, prend l'autoroute, traverse la campagne et franchit les montagnes, puis revient en ville. Vous la suivez d'en haut. Toutes les deux minutes environ, elle rencontre une situation de l'examen : tout s'arrête et vous choisissez ce que fait le conducteur.",
             "سيارة تقود نفسها خارج دار لبيضا، عبر الطريق السيار والبادية والجبال، ثم تعود إلى المدينة. تتابعها من الأعلى. كل دقيقتين تقريباً تصادف موقفاً من الامتحان: يتوقف كل شيء وتختار ما يفعله السائق."),
        ["Your trip"] = ("Votre voyage", "رحلتك"),
        ["situations behind you"] = ("situations derrière vous", "مواقف تجاوزتها"),
        ["The trip could not be set up. Please start again."] = ("Le voyage n'a pas pu être préparé. Veuillez recommencer.", "تعذّر تجهيز الرحلة. يرجى البدء من جديد."),
        ["{0} of {1} situations"] = ("{0} situations sur {1}", "{0} من {1} مواقف"),
        ["How it works"] = ("Comment ça marche", "كيف تجري"),
        ["Watch the road. The car drives by the book between the situations."] = ("Regardez la route. Entre les situations, la voiture roule dans les règles.", "راقب الطريق. بين المواقف تسير السيارة وفق القواعد."),
        ["When everything stops, pick what the driver should do."] = ("Quand tout s'arrête, choisissez ce que doit faire le conducteur.", "عندما يتوقف كل شيء، اختر ما يجب أن يفعله السائق."),
        ["Right: the car does it and the trip goes on. Wrong: you see where it leads, then time goes back and you choose again."] =
            ("Bonne réponse : la voiture l'exécute et le voyage continue. Mauvaise réponse : vous voyez où elle mène, puis le temps revient en arrière et vous choisissez de nouveau.",
             "جواب صحيح: تنفذه السيارة وتستمر الرحلة. جواب خاطئ: ترى إلى أين يؤدي، ثم يعود الزمن إلى الوراء وتختار من جديد."),
        ["Keys: 1, 2, 3 to answer · Enter to go on · [ and ] turn the view · − and + zoom · C changes the camera."] =
            ("Touches : 1, 2, 3 pour répondre · Entrée pour continuer · [ et ] tournent la vue · − et + zooment · C change de caméra.",
             "المفاتيح: 1 و2 و3 للإجابة · Enter للمتابعة · [ و] لتدوير المنظر · − و+ للتكبير والتصغير · C لتغيير الكاميرا."),
        ["About {0} minutes for the whole trip"] = ("Environ {0} minutes pour tout le voyage", "حوالي {0} دقيقة للرحلة كاملة"),
        ["Start from the beginning"] = ("Recommencer depuis le début", "البدء من جديد"),
        ["Carry on the trip"] = ("Continuer le voyage", "متابعة الرحلة"),
        ["Set off on the trip"] = ("Partir en voyage", "انطلق في الرحلة"),
        ["Watch the car cross the country from above. Every couple of minutes it meets one of the {0} situations: pick what to do, and see what happens."] =
            ("Suivez d'en haut la voiture qui traverse le pays. Toutes les deux minutes environ, elle rencontre l'une des {0} situations : choisissez quoi faire, et voyez ce qui se passe.",
             "تابع من الأعلى السيارة وهي تعبر البلاد. كل دقيقتين تقريباً تصادف أحد المواقف الـ{0}: اختر ما تفعله وشاهد ما يحدث."),

        // ------------------------------------------------------------ the drive
        ["Turn the view left"] = ("Tourner la vue à gauche", "تدوير المنظر إلى اليسار"),
        ["Turn the view right"] = ("Tourner la vue à droite", "تدوير المنظر إلى اليمين"),
        ["Zoom out"] = ("Dézoomer", "تصغير"),
        ["Zoom in"] = ("Zoomer", "تكبير"),
        ["Follow the car"] = ("Suivre la voiture", "تتبّع السيارة"),
        ["Drag to look around · right-drag to turn · scroll or pinch to zoom · double-click to follow the car"] =
            ("Glissez pour regarder autour · clic droit pour tourner · molette ou pincement pour zoomer · double-clic pour suivre la voiture",
             "اسحب لتنظر حولك · اسحب بالزر الأيمن للتدوير · العجلة أو القرص للتكبير · انقر مرتين لتتبّع السيارة"),
        ["On the road"] = ("En route", "على الطريق"),
        ["Next situation within {0}"] = ("Prochaine situation dans {0} au plus", "الموقف التالي خلال {0}"),
        ["Skip ahead"] = ("Avancer", "تقدّم"),
        ["Time went back. Choose again."] = ("Le temps est revenu en arrière. Choisissez de nouveau.", "عاد الزمن إلى الوراء. اختر من جديد."),
        ["Your choice:"] = ("Votre choix :", "اختيارك:"),
        ["Right, first time"] = ("Juste, du premier coup", "صحيح من المحاولة الأولى"),
        ["Right"] = ("Juste", "صحيح"),
        ["Carry on"] = ("Continuer", "متابعة"),
        ["End of the trip"] = ("Fin du voyage", "نهاية الرحلة"),
        ["Crash!"] = ("Accident !", "حادثة!"),
        ["That will cost you"] = ("Cela va vous coûter cher", "سيكلفك ذلك غالياً"),
        ["That goes wrong"] = ("Ça tourne mal", "الأمور تسوء"),
        ["The car was stopped a hair's breadth from the impact. On the road, nobody would have stopped it."] =
            ("La voiture a été arrêtée à un cheveu du choc. Sur la route, personne ne l'aurait arrêtée.", "أوقِفت السيارة على بعد شعرة من الاصطدام. على الطريق لن يوقفها أحد."),
        ["It ended in a collision."] = ("Cela s'est terminé par une collision.", "انتهى الأمر باصطدام."),
        ["Go back in time and choose again"] = ("Revenir en arrière et choisir de nouveau", "العودة بالزمن والاختيار من جديد"),
        ["Going back in time…"] = ("Retour en arrière…", "العودة بالزمن…"),
        ["A little further along the road…"] = ("Un peu plus loin sur la route…", "أبعد قليلاً على الطريق…"),
        ["On the road again…"] = ("De nouveau en route…", "على الطريق من جديد…"),
        ["Your place in the trip is kept: you can come back to it later."] = ("Votre avancée est gardée : vous pourrez reprendre plus tard.", "يُحفظ موضعك في الرحلة: يمكنك العودة إليه لاحقاً."),
        ["Stop here"] = ("S'arrêter ici", "التوقف هنا"),

        // ------------------------------------------------------------ the report
        ["The trip so far"] = ("Le voyage jusqu'ici", "الرحلة حتى الآن"),
        ["{0} of {1} situations right at the first try"] = ("{0} situations sur {1} justes du premier coup", "{0} من {1} مواقف صحيحة من المحاولة الأولى"),
        ["{0} situations still ahead. Your place is kept."] = ("Encore {0} situations devant vous. Votre avancée est gardée.", "ما زالت أمامك {0} مواقف. يُحفظ موضعك."),
        ["Where time had to go back"] = ("Là où le temps a dû revenir en arrière", "حيث اضطر الزمن إلى العودة"),
        ["The map of the trip"] = ("La carte du voyage", "خريطة الرحلة"),
    };
}
