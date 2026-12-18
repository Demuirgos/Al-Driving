namespace ElDriving.Data;

public static partial class Signs
{
    public static IReadOnlyList<string> Categories { get; } = new[] { "Priority", "Danger", "Prohibition", "Obligation", "Information", "Direction", "Panels", "Markings", "Temporary" };

    public static IReadOnlyList<SignInfo> All { get; } = Base().Concat(More()).OrderBy(s => IndexOf(s.Category)).ToList();

    private static int IndexOf(string category) { for (int i = 0; i < Categories.Count; i++) if (Categories[i] == category) return i; return 99; }

    private static List<SignInfo> Base() => new()
    {
        new("stop", "Stop", "Arrêt obligatoire", "Priority", "Complete stop at the line, then give way to all traffic."),
        new("yield", "Give way", "Cédez le passage", "Priority", "Give way to traffic on the road you are joining; stop only if needed."),
        new("priority-road", "Priority road", "Route prioritaire", "Priority", "You have priority at the following junctions."),
        new("end-priority", "End of priority road", "Fin de route prioritaire", "Priority", "Your priority ends; general rules apply again."),
        new("priority-intersection", "Junction where you have priority", "Intersection avec route non prioritaire", "Priority", "At the next junction only, side roads must give way to you."),
        new("priority-oncoming", "Priority over oncoming traffic", "Priorité par rapport à la circulation venant en sens inverse", "Priority", "In the narrow passage ahead, oncoming drivers must wait for you."),
        new("yield-oncoming", "Give way to oncoming traffic", "Cédez le passage à la circulation venant en sens inverse", "Priority", "In the narrow passage ahead, you must wait for oncoming drivers."),

        new("danger-priority-right", "Junction: priority to the right", "Intersection — priorité à droite", "Danger", "Give way to vehicles coming from your right."),
        new("danger-generic", "Other danger", "Autres dangers", "Danger", "A danger not covered by another sign; a panel usually explains it."),
        new("danger-children", "Children", "Endroit fréquenté par les enfants", "Danger", "School or play area: slow down, expect children."),
        new("danger-pedestrians", "Pedestrian crossing ahead", "Passage pour piétons", "Danger", "Prepare to stop for pedestrians."),
        new("danger-bend-right", "Bend to the right", "Virage à droite", "Danger", "Slow down before the bend."),
        new("danger-roundabout", "Roundabout ahead", "Carrefour à sens giratoire", "Danger", "Slow down; check the priority at the entry."),
        new("danger-lights", "Traffic lights ahead", "Feux tricolores", "Danger", "A junction controlled by lights is coming."),
        new("danger-works", "Road works", "Travaux", "Danger", "Workers and machines on or near the road."),
        new("danger-bend-left", "Dangerous bend to the left", "Virage dangereux à gauche", "Danger", "A sharp bend to the left: slow down before it and keep to your lane."),
        new("danger-descent", "Steep descent", "Descente dangereuse", "Danger", "A steep downhill: use a low gear and the engine to brake. Going down, give way to vehicles climbing on a narrow road."),
        new("danger-animals", "Domestic animals", "Passage d'animaux domestiques", "Danger", "Farm animals may be on the road: slow down, do not use the horn, pass wide and slowly."),
        new("danger-narrow", "Road narrows", "Chaussée rétrécie", "Danger", "The carriageway gets narrower; be ready to give way."),

        new("no-entry", "No entry", "Sens interdit", "Prohibition", "No vehicle may enter — usually the exit of a one-way street."),
        new("all-prohibited", "Closed to all vehicles", "Circulation interdite", "Prohibition", "No vehicles in either direction."),
        new("speed-30", "Speed limit 30", "Limitation de vitesse", "Prohibition", "Do not exceed 30 km/h."),
        new("speed-40", "Speed limit 40", "Limitation de vitesse", "Prohibition", "Do not exceed 40 km/h."),
        new("speed-60", "Speed limit 60", "Limitation de vitesse", "Prohibition", "Do not exceed 60 km/h (default in built-up areas)."),
        new("speed-100", "Speed limit 100", "Limitation de vitesse", "Prohibition", "Do not exceed 100 km/h (default outside towns)."),
        new("speed-120", "Speed limit 120", "Limitation de vitesse", "Prohibition", "Do not exceed 120 km/h (motorway maximum)."),
        new("no-overtaking", "No overtaking", "Interdiction de dépasser", "Prohibition", "Do not overtake motor vehicles other than two-wheelers."),
        new("no-left-turn", "No left turn", "Interdiction de tourner à gauche", "Prohibition", "Turning left at the next junction is forbidden."),
        new("no-u-turn", "No U-turn", "Demi-tour interdit", "Prohibition", "Do not make a U-turn."),
        new("no-parking", "No parking", "Stationnement interdit", "Prohibition", "You may stop briefly but not park."),
        new("no-stopping", "No stopping or parking", "Arrêt et stationnement interdits", "Prohibition", "Not even a brief stop."),
        new("no-horn", "No horn", "Signaux sonores interdits", "Prohibition", "Use of the horn is forbidden (e.g. near hospitals)."),
        new("no-trucks", "No heavy goods vehicles", "Accès interdit aux poids lourds", "Prohibition", "Lorries may not enter."),

        new("straight-mandatory", "Straight ahead only", "Direction obligatoire", "Obligation", "You must continue straight on."),
        new("turn-right-mandatory", "Turn right", "Direction obligatoire à droite", "Obligation", "You must turn right."),
        new("keep-right", "Keep right", "Contournement obligatoire", "Obligation", "Pass the obstacle on the right."),
        new("roundabout-mandatory", "Roundabout", "Sens giratoire obligatoire", "Obligation", "Drive round in the direction of the arrows."),
        new("min-speed-30", "Minimum speed 30", "Vitesse minimale obligatoire", "Obligation", "You must drive at least 30 km/h (when conditions allow)."),

        new("one-way", "One-way street", "Sens unique", "Information", "Traffic flows only in the direction of the arrow."),
        new("pedestrian-crossing", "Pedestrian crossing", "Passage pour piétons", "Information", "Location of a zebra crossing."),
        new("parking", "Parking", "Parking", "Information", "Parking is allowed here."),
        new("hospital", "Hospital", "Hôpital", "Information", "Hospital nearby — be quiet and careful."),
        new("dead-end", "Dead end", "Impasse", "Information", "The road has no through exit."),
        new("motorway", "Motorway", "Autoroute", "Information", "Start of motorway rules (120 km/h max, no pedestrians…)."),
        new("motorway-end", "End of motorway", "Fin d'autoroute", "Information", "Motorway rules end: lower speed limits and ordinary road rules apply again."),
        new("agglo-start", "Entering a built-up area", "Entrée d'agglomération", "Information", "Town limits: the urban speed limit (60 km/h unless signed otherwise) starts here."),
        new("agglo-end", "Leaving a built-up area", "Sortie d'agglomération", "Information", "End of the town: the out-of-town speed limits apply again."),
    };

    public static SignInfo? Get(string code) => All.FirstOrDefault(s => s.Code == code);
}
