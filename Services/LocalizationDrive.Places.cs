namespace ElDriving.Services;

// French and Arabic for the breakdown procedure, the lamps, the cyclists, the places on the road (crests, level crossings,
// tunnels, road works), wide vehicles, the hill-start and reverse drills and the ghost run.
internal static partial class LocalizationDrive
{
    private static readonly Template[] MoreTemplates =
    [
        T("Came up to a blind crest at {0} km/h", "Arrivée à {0} km/h sur un sommet de côte sans visibilité", "اقتربت من قمة مرتفع بلا رؤية بسرعة {0} كم/س"),
        T("Approached the level crossing at {0} km/h", "Approche du passage à niveau à {0} km/h", "اقتربت من الممر السككي بسرعة {0} كم/س"),
        T("{0} km/h through the road works (limit {1})", "{0} km/h dans les travaux (limite {1})", "{0} كم/س في منطقة الأشغال (الحد {1})"),
        T("Passed a group of pedestrians at {0} km/h", "Passage à {0} km/h près d'un groupe de piétons", "مررت بجانب مجموعة من الراجلين بسرعة {0} كم/س"),
        T("Ended {0} m from the kerb", "Arrêt à {0} m du trottoir", "توقفت على بعد {0} م من الرصيف"),
        T("Slowly, close to the kerb ({0} cm) and straight, well into the side road.",
          "Lentement, près du trottoir ({0} cm) et droit, bien engagé dans la rue latérale.",
          "ببطء، قريباً من الرصيف ({0} سم) ومستقيماً، داخل الطريق الجانبي جيداً."),
        T("The triangle stands about {0} m behind the vehicle, where the traffic sees it in time to slow down and move out.",
          "Le triangle est à environ {0} m derrière le véhicule : les autres le voient à temps pour ralentir et s'écarter.",
          "المثلث على بعد حوالي {0} م خلف المركبة، حيث يراه السائقون في الوقت المناسب لتخفيف السرعة والابتعاد."),
    ];

    private static readonly Dictionary<string, (string Fr, string Ar)> MoreTexts = new()
    {
        // Keys, HUD, touch buttons
        ["Headlight flash"] = ("Appel de phares", "إشارة ضوئية بالمصابيح"),
        ["Fog lamps"] = ("Feux de brouillard", "أضواء الضباب"),
        ["Warning triangle"] = ("Triangle de présignalisation", "مثلث التشوير المسبق"),
        ["Breakdown: the engine has cut out"] = ("Panne : le moteur s'est arrêté", "عطب: توقف المحرك"),
        ["Ghost run"] = ("Course contre votre fantôme", "السباق ضد شبحك"),
        ["Race your ghost"] = ("Affronter votre fantôme", "سابق شبحك"),
        ["best: {0} stars in {1}"] = ("meilleur : {0} étoiles en {1}", "الأفضل: {0} نجوم في {1}"),

        // Flash and fog lamps
        ["Held the headlight flash on the oncoming traffic"] = ("Appel de phares maintenu face aux véhicules venant en sens inverse", "أبقيت الإشارة الضوئية مشتعلة في وجه السير المعاكس"),
        ["A warning flash is short: one or two blinks (Y). Held on, it dazzles the drivers coming the other way like main beam."] =
            ("Un appel de phares est bref : un ou deux éclats (Y). Maintenu, il éblouit ceux qui arrivent en face comme les feux de route.",
             "الإشارة الضوئية قصيرة: ومضة أو ومضتان (Y). إذا استمرت فإنها تبهر السائقين القادمين من الاتجاه المعاكس مثل الأضواء الكاشفة."),
        ["Warned with a flash of the headlights"] = ("Avertissement par un appel de phares", "نبهت بإشارة ضوئية"),
        ["At night and out of town a brief flash of the headlights, not the horn, tells the driver ahead or the one at the junction that you are there."] =
            ("La nuit et hors agglomération, un bref appel de phares, et non l'avertisseur sonore, signale votre présence au conducteur devant ou à l'intersection.",
             "ليلاً وخارج التجمعات العمرانية، تنبه إشارة ضوئية قصيرة، لا المنبه الصوتي، السائق الذي أمامك أو عند التقاطع إلى وجودك."),
        ["Fog lamps on in clear weather"] = ("Feux de brouillard allumés par temps clair", "أضواء الضباب مشتعلة في طقس صافٍ"),
        ["Fog lamps, the rear one above all, are only for fog, falling snow or very heavy rain. In clear weather they dazzle the driver behind: switch them off (U)."] =
            ("Les feux de brouillard, surtout l'arrière, sont réservés au brouillard, à la neige ou à une très forte pluie. Par temps clair, ils éblouissent le conducteur derrière : éteignez-les (U).",
             "أضواء الضباب، والخلفي منها خاصة، للضباب أو تساقط الثلج أو المطر الغزير جداً فقط. في الطقس الصافي تبهر السائق الذي خلفك: أطفئها (U)."),
        ["Fog lamps on in the fog"] = ("Feux de brouillard allumés dans le brouillard", "أضواء الضباب مشتعلة في الضباب"),
        ["With visibility under 100 m, the fog lamps front and rear help the others see you in time."] =
            ("Avec une visibilité inférieure à 100 m, les feux de brouillard avant et arrière aident les autres à vous voir à temps.",
             "عندما تقل الرؤية عن 100 م، تساعد أضواء الضباب الأمامية والخلفية الآخرين على رؤيتك في الوقت المناسب."),

        // Breakdown
        ["Hazard lights on (K), coast onto the hard shoulder as far right as you can, then set the warning triangle (I) at least 100 m behind and wait behind the barrier."] =
            ("Feux de détresse (K), laissez-vous rouler sur la bande d'arrêt d'urgence le plus à droite possible, placez le triangle (I) à au moins 100 m en arrière et attendez derrière la glissière.",
             "شغّل أضواء الاستغاثة (K)، واترك المركبة تنساب إلى شريط التوقف الاضطراري أقصى اليمين، ثم ضع المثلث (I) على بعد 100 م على الأقل خلفها وانتظر خلف الحاجز."),
        ["Hazard lights on (K), coast in to the right, out of the traffic and away from a bend, a crest, a bridge or a tunnel, then set the warning triangle (I) at least 30 m behind."] =
            ("Feux de détresse (K), laissez-vous rouler vers la droite, hors de la circulation et loin d'un virage, d'un sommet de côte, d'un pont ou d'un tunnel, puis placez le triangle (I) à au moins 30 m en arrière.",
             "شغّل أضواء الاستغاثة (K)، واترك المركبة تنساب إلى اليمين خارج حركة السير وبعيداً عن منعرج أو قمة مرتفع أو قنطرة أو نفق، ثم ضع المثلث (I) على بعد 30 م على الأقل خلفها."),
        ["Warning triangle picked up"] = ("Triangle ramassé", "تم رفع المثلث"),
        ["Put it back in the boot before you drive on."] = ("Rangez-le dans le coffre avant de repartir.", "أعده إلى صندوق السيارة قبل أن تواصل."),
        ["Set the warning triangle"] = ("Triangle de présignalisation posé", "وضعت مثلث التشوير المسبق"),
        ["Left the warning triangle on the road"] = ("Triangle laissé sur la route", "تركت المثلث على الطريق"),
        ["Pick the triangle up (I) and put it away before driving on: left behind, it is an obstacle and it warns of nothing."] =
            ("Ramassez le triangle (I) et rangez-le avant de repartir : oublié, c'est un obstacle qui ne signale plus rien.",
             "ارفع المثلث (I) وضعه في مكانه قبل أن تنطلق: إذا تُرك أصبح عائقاً لا ينبه إلى شيء."),
        ["Broke down in the traffic lane"] = ("Panne immobilisée dans la voie de circulation", "توقفت المركبة المعطلة في ممر السير"),
        ["As soon as the engine dies, signal right and use the momentum left to coast onto the hard shoulder, as far right as possible."] =
            ("Dès que le moteur s'arrête, clignotant à droite et profitez de l'élan pour gagner la bande d'arrêt d'urgence, le plus à droite possible.",
             "بمجرد توقف المحرك، أشر إلى اليمين واستعمل الاندفاع المتبقي للوصول إلى شريط التوقف الاضطراري أقصى اليمين."),
        ["As soon as the engine dies, signal right and use the momentum left to coast in to the kerb or the verge, out of the traffic."] =
            ("Dès que le moteur s'arrête, clignotant à droite et profitez de l'élan pour gagner le trottoir ou l'accotement, hors de la circulation.",
             "بمجرد توقف المحرك، أشر إلى اليمين واستعمل الاندفاع المتبقي للوصول إلى الرصيف أو جانب الطريق خارج حركة السير."),
        ["Came to rest in a tunnel"] = ("Immobilisé dans un tunnel", "توقفت داخل نفق"),
        ["Came to rest on a bridge"] = ("Immobilisé sur un pont", "توقفت فوق قنطرة"),
        ["Came to rest close to a bend"] = ("Immobilisé près d'un virage", "توقفت قرب منعرج"),
        ["Came to rest on the crest of a hill"] = ("Immobilisé au sommet d'une côte", "توقفت فوق قمة مرتفع"),
        ["Came to rest on the approach to a level crossing"] = ("Immobilisé à l'approche d'un passage à niveau", "توقفت عند الاقتراب من ممر سككي"),
        ["Where you can still choose, coast on past the bend, the crest, the bridge or the tunnel: stopped there, you are seen too late."] =
            ("Si vous avez encore le choix, laissez-vous rouler au-delà du virage, du sommet, du pont ou du tunnel : arrêté là, on vous voit trop tard.",
             "إن كان لا يزال بإمكانك الاختيار، تجاوز المنعرج أو القمة أو القنطرة أو النفق: إذا توقفت هناك فلن يراك الآخرون إلا متأخرين."),
        ["Got the broken-down vehicle out of the traffic"] = ("Véhicule en panne dégagé de la circulation", "أخرجت المركبة المعطلة من حركة السير"),
        ["You coasted onto the hard shoulder."] = ("Vous avez gagné la bande d'arrêt d'urgence.", "وصلت إلى شريط التوقف الاضطراري."),
        ["You coasted in to the edge of the road, out of the traffic and where you can be seen."] =
            ("Vous vous êtes rangé au bord de la route, hors de la circulation et là où l'on vous voit.", "توقفت على حافة الطريق خارج حركة السير وفي مكان يمكن رؤيتك فيه."),
        ["No warning triangle behind the broken-down vehicle"] = ("Pas de triangle derrière le véhicule en panne", "لا يوجد مثلث خلف المركبة المعطلة"),
        ["A vehicle stopped on the road by a breakdown must be signalled with the warning triangle (I), at least 30 m behind it (100 m on the motorway), as well as the hazard lights."] =
            ("Un véhicule immobilisé par une panne doit être signalé par le triangle (I), à au moins 30 m en arrière (100 m sur autoroute), en plus des feux de détresse.",
             "يجب تشوير المركبة المتوقفة بسبب عطب بالمثلث (I) على بعد 30 م على الأقل خلفها (100 م في الطريق السيار)، إضافة إلى أضواء الاستغاثة."),
        ["The engine runs again"] = ("Le moteur tourne de nouveau", "المحرك يعمل من جديد"),
        ["Pick up the warning triangle (I), switch off the hazard lights (K), then signal, check your mirror and blind spot, and rejoin when it is clear."] =
            ("Ramassez le triangle (I), éteignez les feux de détresse (K), puis clignotant, rétroviseur, angle mort, et repartez quand la voie est libre.",
             "ارفع المثلث (I)، وأطفئ أضواء الاستغاثة (K)، ثم أشر وانظر في المرآة والزاوية الميتة، وعد إلى السير عندما يكون الطريق خالياً."),
        ["Switch off the hazard lights (K), then signal, check your mirror and blind spot, and rejoin when it is clear."] =
            ("Éteignez les feux de détresse (K), puis clignotant, rétroviseur, angle mort, et repartez quand la voie est libre.",
             "أطفئ أضواء الاستغاثة (K)، ثم أشر وانظر في المرآة والزاوية الميتة، وعد إلى السير عندما يكون الطريق خالياً."),

        // Stopping places
        ["Stopped in a tunnel"] = ("Arrêt dans un tunnel", "توقفت داخل نفق"),
        ["Stopped on a bridge"] = ("Arrêt sur un pont", "توقفت فوق قنطرة"),
        ["Stopped close to a bend"] = ("Arrêt près d'un virage", "توقفت قرب منعرج"),
        ["Stopped on the crest of a hill"] = ("Arrêt au sommet d'une côte", "توقفت فوق قمة مرتفع"),
        ["Stopped on the approach to a level crossing"] = ("Arrêt à l'approche d'un passage à niveau", "توقفت عند الاقتراب من ممر سككي"),
        ["Never stop or park where you are seen too late: on or near a bend, on the crest of a hill, on a bridge, in a tunnel or by a level crossing."] =
            ("Ne vous arrêtez jamais là où l'on vous voit trop tard : dans ou près d'un virage, au sommet d'une côte, sur un pont, dans un tunnel ou près d'un passage à niveau.",
             "لا تتوقف أبداً حيث لا يراك الآخرون إلا متأخرين: في منعرج أو قربه، فوق قمة مرتفع، فوق قنطرة، داخل نفق أو قرب ممر سككي."),
        ["Near the top of a hill you cannot see what is beyond it: slow down, keep well to the right and be ready to stop."] =
            ("Près d'un sommet de côte, on ne voit pas au-delà : ralentissez, serrez bien à droite et soyez prêt à vous arrêter.",
             "قرب قمة المرتفع لا ترى ما وراءها: خفف السرعة والتزم أقصى اليمين وكن مستعداً للتوقف."),
        ["Approach a level crossing at a moderate speed, ready to stop if the lights flash or the barriers come down. Never overtake near it."] =
            ("Abordez un passage à niveau à vitesse modérée, prêt à vous arrêter si les feux clignotent ou si les barrières s'abaissent. Ne dépassez jamais à proximité.",
             "اقترب من الممر السككي بسرعة معتدلة، مستعداً للتوقف إذا ومضت الأضواء أو نزلت الحواجز. لا تتجاوز أبداً بالقرب منه."),

        // Tunnels
        ["No headlights in the tunnel"] = ("Pas de feux dans le tunnel", "بدون أضواء داخل النفق"),
        ["In a tunnel, switch on the dipped headlights (L) even by day: to see, and above all to be seen."] =
            ("Dans un tunnel, allumez les feux de croisement même de jour : pour voir et surtout être vu.",
             "داخل النفق شغّل أضواء التقاطع حتى في النهار: لترى، وخاصة لكي تُرى."),
        ["Headlights on in the tunnel"] = ("Feux allumés dans le tunnel", "الأضواء مشتعلة داخل النفق"),
        ["Dipped headlights on through the tunnel: you see and you are seen."] = ("Feux de croisement allumés dans le tunnel : vous voyez et vous êtes vu.", "أضواء التقاطع مشتعلة عبر النفق: ترى وتُرى."),
        ["Stopped in the tunnel"] = ("Arrêt dans le tunnel", "توقفت داخل النفق"),
        ["Stopping in a tunnel is forbidden except for a breakdown or a queue: there is nowhere for the others to go."] =
            ("L'arrêt dans un tunnel est interdit sauf panne ou file d'attente : les autres n'ont nulle part où aller.",
             "التوقف داخل النفق ممنوع إلا في حالة عطب أو طابور: لا مكان يذهب إليه الآخرون."),
        ["Overtook in the tunnel"] = ("Dépassement dans le tunnel", "تجاوزت داخل النفق"),
        ["Overtaking is forbidden in a tunnel with one lane each way: there is no room to get out of trouble."] =
            ("Le dépassement est interdit dans un tunnel à une voie par sens : il n'y a aucune place pour se sortir d'une situation dangereuse.",
             "التجاوز ممنوع داخل نفق بممر واحد في كل اتجاه: لا مجال للخروج من الخطر."),

        // Road works
        ["Temporary signs at road works are obeyed like any other: slow to the limit shown, there are people working behind the cones."] =
            ("Les panneaux temporaires de chantier s'imposent comme les autres : ralentissez à la limite indiquée, des gens travaillent derrière les cônes.",
             "علامات الأشغال المؤقتة تُحترم مثل غيرها: خفف إلى الحد المبين، فهناك أشخاص يعملون خلف الأقماع."),
        ["Through the road works carefully"] = ("Traversée prudente des travaux", "عبرت منطقة الأشغال بحذر"),
        ["You slowed down for the temporary signs and kept clear of the works."] = ("Vous avez ralenti pour les panneaux temporaires et gardé vos distances avec le chantier.", "خففت السرعة للعلامات المؤقتة وابتعدت عن الأشغال."),
        ["Drove past the flagman's STOP"] = ("Passage devant le piquet STOP du signaleur", "تجاوزت لوحة قف لعامل الورش"),
        ["At road works the flagman's paddle overrides the signs: on the red STOP side, wait before him until he turns it to the green side."] =
            ("Sur un chantier, le piquet du signaleur prime sur les panneaux : face rouge STOP, attendez avant lui jusqu'à ce qu'il présente la face verte.",
             "في الأشغال تتقدم لوحة عامل الورش على العلامات: عندما يعرض الوجه الأحمر «قف» انتظر قبله حتى يقلبها إلى الوجه الأخضر."),
        ["Waited for the flagman"] = ("Attente du signaleur respectée", "انتظرت عامل الورش"),
        ["You stopped at the STOP paddle and went through the works once he showed GO."] =
            ("Vous vous êtes arrêté au piquet STOP et êtes passé quand il a montré le vert.", "توقفت عند لوحة «قف» ومررت عبر الأشغال عندما أظهر الإذن بالمرور."),

        // Groups of pedestrians
        ["When you pass a group of pedestrians, a procession or a column walking on the road, slow to 30 km/h and leave them plenty of room."] =
            ("Pour dépasser un groupe de piétons, un cortège ou une colonne marchant sur la route, ralentissez à 30 km/h et laissez-leur beaucoup de place.",
             "عند المرور بجانب مجموعة من الراجلين أو موكب أو صف يمشي على الطريق، خفف إلى 30 كم/س واترك لهم مسافة كافية."),
        ["Slowed for the group of pedestrians"] = ("Ralentissement pour le groupe de piétons", "خففت السرعة لمجموعة الراجلين"),
        ["You passed the group walking on the road at walking-group speed, with room to spare."] =
            ("Vous avez dépassé le groupe marchant sur la route à vitesse réduite, avec une bonne marge.", "مررت بجانب المجموعة التي تمشي على الطريق بسرعة منخفضة ومع مسافة كافية."),

        // Wide vehicles
        ["Did not make room for the oncoming vehicle"] = ("Pas de place laissée au véhicule venant en sens inverse", "لم تفسح المجال للمركبة القادمة"),
        ["Driving a wide vehicle on a narrow road, move right over and slow down, or stop, to let oncoming traffic pass."] =
            ("Au volant d'un véhicule large sur une route étroite, serrez à droite et ralentissez, voire arrêtez-vous, pour laisser passer ceux qui arrivent en face.",
             "عند قيادة مركبة عريضة على طريق ضيق، التزم أقصى اليمين وخفف السرعة أو توقف ليمر القادمون من الاتجاه المعاكس."),
        ["Made room on the narrow road"] = ("Place laissée sur la route étroite", "أفسحت المجال على الطريق الضيق"),
        ["You kept your wide vehicle right over and slowed down so the oncoming driver could pass."] =
            ("Vous avez serré votre véhicule large à droite et ralenti pour laisser passer le conducteur venant en face.", "التزمت بمركبتك العريضة أقصى اليمين وخففت السرعة ليمر السائق القادم."),
        ["Held up the traffic behind"] = ("Circulation retenue derrière vous", "عرقلت السير خلفك"),
        ["Driving a slow or wide vehicle, keep right over (and ease off) where the road allows, so the faster vehicles queued behind can overtake."] =
            ("Avec un véhicule lent ou large, serrez à droite (et ralentissez) là où la route le permet, pour que les véhicules plus rapides derrière puissent dépasser.",
             "عند قيادة مركبة بطيئة أو عريضة، التزم أقصى اليمين (وخفف السرعة) حيث يسمح الطريق، ليتمكن الأسرع خلفك من التجاوز."),
        ["Let the traffic behind overtake"] = ("Dépassement facilité pour ceux qui suivent", "سمحت لمن خلفك بالتجاوز"),
        ["You kept right over so the vehicles behind could get past your slow vehicle."] =
            ("Vous avez serré à droite pour que les véhicules derrière puissent dépasser votre véhicule lent.", "التزمت أقصى اليمين ليتمكن من خلفك من تجاوز مركبتك البطيئة."),

        // Cyclists
        ["Turned right across a cyclist going straight on"] = ("Virage à droite devant un cycliste allant tout droit", "انعطفت يميناً أمام دراج يسير مستقيماً"),
        ["Turned right across a rider going straight on"] = ("Virage à droite devant un deux-roues allant tout droit", "انعطفت يميناً أمام سائق دراجة نارية يسير مستقيماً"),
        ["Before turning right, check the right mirror and over your shoulder: a cyclist in the cycle lane, or a rider by the kerb, going straight on has priority. Let them pass, then turn behind them."] =
            ("Avant de tourner à droite, regardez le rétroviseur droit et par-dessus l'épaule : un cycliste sur la bande cyclable, ou un deux-roues le long du trottoir, qui va tout droit est prioritaire. Laissez-le passer, puis tournez derrière lui.",
             "قبل الانعطاف يميناً، انظر في المرآة اليمنى ومن فوق كتفك: الدراج في ممر الدراجات أو سائق الدراجة قرب الرصيف الذي يسير مستقيماً له الأولوية. دعه يمر ثم انعطف خلفه."),
        ["Let the cyclist go before turning right"] = ("Cycliste laissé passer avant de tourner à droite", "تركت الدراج يمر قبل الانعطاف يميناً"),
        ["You waited for the cyclist going straight on beside you, then turned behind them."] =
            ("Vous avez attendu le cycliste qui allait tout droit à côté de vous, puis vous avez tourné derrière lui.", "انتظرت الدراج الذي يسير مستقيماً بجانبك ثم انعطفت خلفه."),

        // Hill start
        ["Stopped on the hill"] = ("Arrêt en côte", "توقفت في المنحدر"),
        ["Hold the car on the foot brake. To go: a little throttle, clutch up to the biting point, then release the brake as the car pulls."] =
            ("Tenez la voiture au frein. Pour repartir : un peu d'accélérateur, embrayage jusqu'au point de patinage, puis relâchez le frein quand la voiture tire.",
             "أمسك السيارة بالفرامل. للانطلاق: قليل من البنزين، ارفع القابض إلى نقطة التعشيق، ثم حرر الفرامل عندما تبدأ السيارة بالجر."),
        ["Hold the car on the foot brake. To go: move your foot to the throttle quickly and smoothly, before it rolls back."] =
            ("Tenez la voiture au frein. Pour repartir : passez vite et en douceur à l'accélérateur, avant qu'elle ne recule.",
             "أمسك السيارة بالفرامل. للانطلاق: انقل قدمك إلى دواسة البنزين بسرعة وسلاسة قبل أن ترجع إلى الخلف."),
        ["Clean hill start"] = ("Démarrage en côte réussi", "انطلاق ناجح في المنحدر"),
        ["You moved off up the slope without rolling back or stalling."] = ("Vous êtes reparti en montée sans reculer ni caler.", "انطلقت صعوداً دون الرجوع إلى الخلف ودون توقف المحرك."),
        ["Rolled back on the hill start"] = ("Recul au démarrage en côte", "رجعت إلى الخلف عند الانطلاق في المنحدر"),
        ["Hold the car on the brake until the engine pulls: with a clutch, find the biting point first; then release the brake."] =
            ("Tenez la voiture au frein jusqu'à ce que le moteur tire : avec embrayage, trouvez d'abord le point de patinage, puis relâchez le frein.",
             "أمسك السيارة بالفرامل حتى يجر المحرك: مع القابض، ابحث أولاً عن نقطة التعشيق ثم حرر الفرامل."),

        // Reverse round a corner
        ["Reverse into the road on the right"] = ("Marche arrière dans la rue à droite", "الرجوع إلى الخلف في الطريق على اليمين"),
        ["Drive past the side road on your right and stop close to the kerb, about two car lengths beyond it. Then look all round and reverse slowly round the corner, keeping close to the kerb, until you are well into the side road."] =
            ("Dépassez la rue à votre droite et arrêtez-vous près du trottoir, environ deux longueurs de voiture après. Puis regardez tout autour et reculez lentement dans l'angle, près du trottoir, jusqu'à être bien engagé dans la rue.",
             "تجاوز الطريق الجانبي على يمينك وتوقف قرب الرصيف بعده بنحو طول سيارتين. ثم انظر حولك وارجع ببطء حول الزاوية قريباً من الرصيف حتى تدخل الطريق الجانبي جيداً."),
        ["Reversed without looking round"] = ("Marche arrière sans regarder autour", "رجعت إلى الخلف دون النظر حولك"),
        ["Before and while reversing, look all round: over both shoulders and through the rear window. A pedestrian may be crossing the side road."] =
            ("Avant et pendant la marche arrière, regardez tout autour : par-dessus les deux épaules et par la lunette arrière. Un piéton peut traverser la rue.",
             "قبل الرجوع وأثناءه، انظر حولك: من فوق الكتفين وعبر الزجاج الخلفي. قد يعبر راجل الطريق الجانبي."),
        ["Reversed too fast"] = ("Marche arrière trop rapide", "رجعت إلى الخلف بسرعة مفرطة"),
        ["Reverse at walking pace: you can stop at once and correct the line."] = ("Reculez au pas : vous pouvez vous arrêter aussitôt et corriger la trajectoire.", "ارجع بسرعة المشي: تستطيع التوقف فوراً وتصحيح المسار."),
        ["Mounted the kerb while reversing"] = ("Montée sur le trottoir en marche arrière", "صعدت الرصيف أثناء الرجوع"),
        ["Turn the wheel a little later and less: follow the kerb at about 30 cm without touching it."] =
            ("Tournez le volant un peu plus tard et moins : suivez le trottoir à environ 30 cm sans le toucher.", "أدر المقود متأخراً قليلاً وبقدر أقل: اتبع الرصيف على بعد 30 سم تقريباً دون لمسه."),
        ["Reverse not done"] = ("Marche arrière non effectuée", "لم تُنجز الرجوع إلى الخلف"),
        ["Stop just past the side road, then reverse into it. The examiner will ask again at the next one."] =
            ("Arrêtez-vous juste après la rue latérale, puis reculez dedans. L'examinateur le redemandera à la suivante.", "توقف بعد الطريق الجانبي مباشرة ثم ارجع إليه. سيطلب الممتحن ذلك مجدداً في الطريق التالي."),
        ["Keep close to the kerb all the way round: within about 50 cm, parallel to it."] =
            ("Restez près du trottoir tout au long du virage : à environ 50 cm, parallèle à lui.", "ابق قريباً من الرصيف طوال المنعطف: على بعد 50 سم تقريباً وموازياً له."),
        ["Ended at an angle to the kerb"] = ("Arrêt en biais par rapport au trottoir", "توقفت مائلاً عن الرصيف"),
        ["Straighten up as the car comes round: finish parallel to the kerb."] = ("Redressez quand la voiture a tourné : terminez parallèle au trottoir.", "استقم عندما تكمل السيارة الدوران: أنهِ موازياً للرصيف."),
        ["Reversed round the corner"] = ("Marche arrière dans l'angle réussie", "رجعت حول الزاوية بنجاح"),

        // Drills
        ["Breaking down"] = ("Tomber en panne", "التعطل على الطريق"),
        ["When the engine dies: hazard lights at once, coast out of the traffic, set the warning triangle well behind, and rejoin safely once it runs again."] =
            ("Quand le moteur s'arrête : feux de détresse aussitôt, sortez de la circulation sur l'élan, placez le triangle loin derrière, et repartez prudemment une fois réparé.",
             "عندما يتوقف المحرك: أضواء الاستغاثة فوراً، اخرج من حركة السير بالاندفاع، ضع المثلث بعيداً في الخلف، وعد إلى السير بأمان بعد الإصلاح."),
        ["A loop of country road. Somewhere along it the engine will cut out."] = ("Une boucle de route de campagne. Quelque part, le moteur va s'arrêter.", "حلقة من طريق قروي. في مكان ما على طولها سيتوقف المحرك."),
        ["Hazard lights on (K) the moment it happens."] = ("Feux de détresse (K) dès que cela arrive.", "أضواء الاستغاثة (K) فور حدوث ذلك."),
        ["Use the momentum to coast in to the right, away from a bend, a crest or a bridge."] = ("Profitez de l'élan pour vous ranger à droite, loin d'un virage, d'un sommet ou d'un pont.", "استعمل الاندفاع للتوقف على اليمين بعيداً عن منعرج أو قمة أو قنطرة."),
        ["Set the warning triangle (I) at least 30 m behind; pick it up (I) before driving on."] = ("Placez le triangle (I) à au moins 30 m derrière ; ramassez-le (I) avant de repartir.", "ضع المثلث (I) على بعد 30 م على الأقل خلفك؛ وارفعه (I) قبل أن تنطلق."),
        ["Hazards off, signal, look, then rejoin."] = ("Feux de détresse éteints, clignotant, regard, puis repartez.", "أطفئ أضواء الاستغاثة، أشر، انظر، ثم عد إلى السير."),
        ["Hill starts"] = ("Démarrages en côte", "الانطلاق في المنحدر"),
        ["Stopping on a slope and moving off again without rolling back or stalling: the hold on the brake, the biting point, the smooth release."] =
            ("S'arrêter en pente et repartir sans reculer ni caler : le maintien au frein, le point de patinage, le relâchement en douceur.",
             "التوقف في منحدر والانطلاق مجدداً دون الرجوع إلى الخلف أو توقف المحرك: الإمساك بالفرامل، نقطة التعشيق، التحرير بسلاسة."),
        ["Town streets on a hillside. Three times, the examiner asks you to pull in on the slope and move off again up the hill."] =
            ("Des rues à flanc de colline. Trois fois, l'examinateur vous demande de vous arrêter dans la pente et de repartir en montée.",
             "شوارع على سفح تل. سيطلب منك الممتحن ثلاث مرات التوقف في المنحدر ثم الانطلاق صعوداً."),
        ["Stop at the kerb when asked and hold the car on the foot brake."] = ("Arrêtez-vous au bord du trottoir quand on vous le demande et tenez la voiture au frein.", "توقف عند الرصيف عندما يُطلب منك وأمسك السيارة بالفرامل."),
        ["Pull in and stop on the hill"] = ("Rangez-vous et arrêtez-vous dans la côte", "توقف على جانب الطريق في المنحدر"),
        ["Signal right, stop at the kerb here on the slope, then move off again up the hill: signal left, mirror, blind spot."] =
            ("Clignotant à droite, arrêtez-vous au bord du trottoir dans la pente, puis repartez en montée : clignotant à gauche, rétroviseur, angle mort.",
             "أشر إلى اليمين، توقف عند الرصيف هنا في المنحدر، ثم انطلق صعوداً: إشارة إلى اليسار، المرآة، الزاوية الميتة."),
        ["Clutch: find the biting point with a little throttle first."] = ("Embrayage : trouvez d'abord le point de patinage avec un peu d'accélérateur.", "القابض: ابحث أولاً عن نقطة التعشيق مع قليل من البنزين."),
        ["Release the brake only as the car starts to pull; never let it roll back."] = ("Relâchez le frein seulement quand la voiture commence à tirer ; ne la laissez jamais reculer.", "حرر الفرامل فقط عندما تبدأ السيارة بالجر؛ لا تتركها ترجع أبداً."),
        ["Reversing round a corner"] = ("Marche arrière dans un angle", "الرجوع إلى الخلف حول زاوية"),
        ["The classic exam manoeuvre: stop past a side road on the right and reverse into it, slowly, close to the kerb, looking all round."] =
            ("La manœuvre classique de l'examen : s'arrêter après une rue à droite et y entrer en marche arrière, lentement, près du trottoir, en regardant tout autour.",
             "مناورة الامتحان الكلاسيكية: التوقف بعد طريق جانبي على اليمين والرجوع إليه ببطء قريباً من الرصيف مع النظر حولك."),
        ["Quiet town streets. The examiner will ask you to reverse into a side road on your right, twice."] =
            ("Des rues calmes. L'examinateur vous demandera deux fois d'entrer en marche arrière dans une rue à droite.", "شوارع هادئة. سيطلب منك الممتحن مرتين الرجوع إلى طريق جانبي على يمينك."),
        ["Stop close to the kerb about two car lengths past the side road."] = ("Arrêtez-vous près du trottoir environ deux longueurs de voiture après la rue.", "توقف قرب الرصيف بعد الطريق الجانبي بنحو طول سيارتين."),
        ["Look all round, then reverse at walking pace."] = ("Regardez tout autour, puis reculez au pas.", "انظر حولك ثم ارجع بسرعة المشي."),
        ["Start turning as the rear wheels reach the corner; keep about 30 cm from the kerb."] = ("Commencez à tourner quand les roues arrière atteignent l'angle ; restez à environ 30 cm du trottoir.", "ابدأ الدوران عندما تصل العجلات الخلفية إلى الزاوية؛ وابق على بعد 30 سم تقريباً من الرصيف."),
        ["Straighten up and stop well into the side road."] = ("Redressez et arrêtez-vous bien engagé dans la rue.", "استقم وتوقف داخل الطريق الجانبي جيداً."),
    };
}
