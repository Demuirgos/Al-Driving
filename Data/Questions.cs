namespace ElDriving.Data;

public static class Questions
{
    private static Question Q(string lesson, string id, string text, string[] options, int answer, string explanation, string? sign = null)
        => new($"{lesson}-{id}", lesson, text, options, answer, explanation, sign);

    public static IReadOnlyList<Question> All { get; } = new List<Question>
    {
        // ---------------- basics
        Q("basics", "1", "Which law is the Moroccan Highway Code?", new[] { "Law 52-05", "Law 18-00", "Dahir of 1953 only", "Law 31-08" }, 0,
            "Law n° 52-05 on the Highway Code has been in force since October 2010."),
        Q("basics", "2", "On which side of the road do you drive in Morocco?", new[] { "Left", "Right", "Either, if the road is empty", "The centre" }, 1,
            "You drive on the right and overtake on the left."),
        Q("basics", "3", "Which of these documents is NOT required to drive a private car?", new[] { "Driving licence", "Carte grise", "Insurance certificate", "Birth certificate" }, 3,
            "You must carry your licence, the registration certificate (carte grise), the insurance certificate and the technical-inspection certificate when applicable."),
        Q("basics", "4", "How many points does a full Moroccan driving licence carry?", new[] { "12", "20", "30", "40" }, 2,
            "A full licence has 30 points. New drivers start on a probationary licence with fewer points."),
        Q("basics", "5", "Which agency is responsible for road safety and the driving-licence system?", new[] { "ONCF", "NARSA", "ONDA", "ANRT" }, 1,
            "NARSA — Agence Nationale de la Sécurité Routière."),
        Q("basics", "6", "Licence category B allows you to drive…", new[] { "Buses", "Heavy goods vehicles", "Cars up to 3.5 t", "Large motorcycles" }, 2,
            "Category B covers cars and light vehicles up to 3.5 t with at most 8 passenger seats besides the driver."),
        Q("basics", "7", "May you cross a continuous white centre line to overtake?", new[] { "Yes, if no one is coming", "No, never", "Only at night", "Only on a straight road" }, 1,
            "A continuous line may never be crossed or straddled."),

        // ---------------- signs
        Q("signs", "1", "What must you do at this sign?", new[] { "Slow down and continue if clear", "Stop completely, then give way to all traffic", "Give way only to the right", "Stop only if a car is coming" }, 1,
            "STOP means a full stop at the line (wheels not turning), then give way to everyone.", "stop"),
        Q("signs", "2", "What does this sign mean?", new[] { "Danger ahead", "Give way to the road you are joining", "No entry", "Priority road" }, 1,
            "The inverted triangle is « Cédez le passage »: you stop only if traffic is coming.", "yield"),
        Q("signs", "3", "This sign means…", new[] { "You have priority at the next junctions", "End of priority", "Roundabout ahead", "Danger" }, 0,
            "The yellow diamond marks a priority road until the end-of-priority sign.", "priority-road"),
        Q("signs", "4", "What does this sign announce?", new[] { "Railway crossing", "Junction with priority to the right", "No parking", "Junction where you have priority" }, 1,
            "The X in a danger triangle announces a junction where priority to the right applies.", "danger-priority-right"),
        Q("signs", "5", "You see this sign at the entrance of a street. You…", new[] { "May enter slowly", "Must not enter", "May enter only to park", "Must turn right" }, 1,
            "No entry (sens interdit): the street is one-way in the other direction.", "no-entry"),
        Q("signs", "6", "The traffic light turns amber as you arrive 40 m away at 50 km/h. You…", new[] { "Accelerate to pass", "Stop at the line", "Sound the horn and go", "Continue at the same speed" }, 1,
            "Steady amber means stop, unless you are too close to stop safely. 40 m at 50 km/h leaves room to stop."),
        Q("signs", "7", "Which has the highest authority?", new[] { "Traffic light", "Road sign", "Police officer's signals", "Priority to the right" }, 2,
            "Police officer > traffic lights > signs > general rules."),
        Q("signs", "8", "In a narrow passage you see this sign. Who goes first?", new[] { "You", "The oncoming driver", "Whoever arrives first", "The bigger vehicle" }, 1,
            "Red-bordered circle with the red arrow: you must give way to oncoming traffic.", "yield-oncoming"),
        Q("signs", "9", "Blue circular signs are…", new[] { "Prohibitions", "Dangers", "Obligations", "Information" }, 2,
            "Blue circles impose an obligation (direction, minimum speed…)."),

        // ---------------- priorities
        Q("priorities", "1", "At a junction with no signs or lights, a car arrives at the same time from your right. Who goes first?", new[] { "You", "The car on your right", "Whoever is faster", "The bigger street" }, 1,
            "General rule: priorité à droite."),
        Q("priorities", "2", "Same junction with no signs: a car arrives from your LEFT. You…", new[] { "Must give way to it", "Have priority, but stay careful", "Must stop completely", "Sound the horn" }, 1,
            "The car on your left must give way to you. Use your priority, but remain ready to react."),
        Q("priorities", "3", "You are stopped at a STOP sign. A car comes from the left on the main road. You…", new[] { "Go, because it is on your left", "Let it pass", "Go if it is far enough to brake", "Flash your lights and go" }, 1,
            "At a STOP sign you give way to all traffic on the other road, left and right."),
        Q("priorities", "4", "At a roundabout with give-way signs at the entries, who has priority?", new[] { "Vehicles entering", "Vehicles already on the roundabout", "Heavy vehicles", "Vehicles on the right" }, 1,
            "With give-way signs at the entries, traffic on the ring has priority."),
        Q("priorities", "5", "The light is green but the traffic beyond the junction is stopped. You…", new[] { "Enter the junction anyway", "Wait before the line until you can clear it", "Use the opposite lane", "Sound the horn" }, 1,
            "Never enter a junction you cannot leave — you would block crossing traffic."),
        Q("priorities", "6", "You drive on a priority road (yellow diamond). A car is waiting at a give-way sign on a side road. You…", new[] { "Stop to let it out", "Continue normally", "Flash it to go", "Give way because it is on the right" }, 1,
            "You have priority. Hesitating for no reason confuses drivers who are correctly waiting."),
        Q("priorities", "7", "You come out of a petrol station. You must give way to…", new[] { "Nobody", "Only cars from the left", "All road users, including pedestrians", "Only heavy vehicles" }, 2,
            "Leaving a private place (car park, station, driveway) you give way to everyone."),
        Q("priorities", "8", "At a roundabout WITHOUT any give-way sign at the entry, which rule applies?", new[] { "Vehicles on the ring have priority", "Priority to the right — entering vehicles have priority", "The largest vehicle goes first", "Nobody has priority" }, 1,
            "Without a give-way sign, the general rule (priority to the right) applies to the entry."),

        // ---------------- speed
        Q("speed", "1", "Default speed limit for cars inside a built-up area?", new[] { "40 km/h", "50 km/h", "60 km/h", "80 km/h" }, 2,
            "60 km/h in agglomération unless signs say otherwise."),
        Q("speed", "2", "Default speed limit for cars on a road outside built-up areas?", new[] { "80 km/h", "90 km/h", "100 km/h", "120 km/h" }, 2,
            "100 km/h outside towns, 120 km/h on motorways."),
        Q("speed", "3", "Maximum speed on a Moroccan motorway?", new[] { "100 km/h", "110 km/h", "120 km/h", "130 km/h" }, 2,
            "120 km/h on autoroutes."),
        Q("speed", "4", "If you double your speed, your braking distance is roughly…", new[] { "The same", "Doubled", "Multiplied by four", "Halved" }, 2,
            "Braking distance grows with the square of the speed."),
        Q("speed", "5", "What is the minimum recommended gap to the vehicle in front?", new[] { "1 car length", "2 seconds", "5 metres", "Half a second" }, 1,
            "Keep at least two seconds — more in rain or at night."),
        Q("speed", "6", "Stopping distance is…", new[] { "Braking distance only", "Reaction distance + braking distance", "Reaction distance only", "Speed × 2" }, 1,
            "You travel during your reaction time, then while braking."),
        Q("speed", "7", "It is raining heavily. The sign says 60. You…", new[] { "Drive at 60", "Adapt and drive slower", "Drive at 70 to get home faster", "Put hazard lights on and drive at 60" }, 1,
            "A limit is a maximum. Braking distance can double on a wet road."),

        // ---------------- sharing
        Q("sharing", "1", "A broken-down truck blocks YOUR lane. A car is coming the other way. You…", new[] { "Pass the truck quickly before the car arrives", "Stop behind the truck and let the car pass", "Flash your lights so the car stops", "Sound the horn and go" }, 1,
            "When the obstacle is on your side, the free space belongs to the oncoming driver."),
        Q("sharing", "2", "A parked van blocks the ONCOMING lane. A car is coming towards you. Who goes first?", new[] { "You", "The oncoming car", "The faster car", "Whoever flashes first" }, 0,
            "The obstacle is on the other side, so the oncoming driver must wait for you."),
        Q("sharing", "3", "On a narrow mountain road, who must give way?", new[] { "The vehicle going uphill", "The vehicle going downhill", "The faster vehicle", "The vehicle on the right" }, 1,
            "Downhill gives way to uphill: restarting uphill is harder."),
        Q("sharing", "4", "Overtaking is forbidden…", new[] { "On a straight road with good visibility", "Near the top of a hill", "On a dashed line", "When the vehicle ahead is slow" }, 1,
            "Overtaking is forbidden where visibility is insufficient: hilltops, bends, junctions."),
        Q("sharing", "5", "On which side do you overtake?", new[] { "Left", "Right", "Either", "Only on the hard shoulder" }, 0,
            "In Morocco you overtake on the left."),
        Q("sharing", "6", "When should you use your indicator?", new[] { "Only on motorways", "Before every change of direction or lane", "Only when other cars are present", "Only at night" }, 1,
            "Signal every manoeuvre early — it informs others, even if you see no one."),
        Q("sharing", "7", "A car is overtaking you. You…", new[] { "Accelerate", "Keep right and do not accelerate", "Move left", "Brake hard" }, 1,
            "Help the overtaking driver by keeping right and maintaining or reducing speed."),

        // ---------------- vulnerable
        Q("vulnerable", "1", "A pedestrian is waiting at the edge of a zebra crossing, clearly about to cross. You…", new[] { "Continue, he is not on the road yet", "Stop and let him cross", "Sound the horn", "Speed up" }, 1,
            "A pedestrian clearly about to use the crossing has priority."),
        Q("vulnerable", "2", "The car in the next lane has stopped before a pedestrian crossing. You…", new[] { "Overtake it", "Slow down and stop too", "Sound the horn", "Change lane and continue" }, 1,
            "It may hide a pedestrian. Never overtake a vehicle stopped before a crossing."),
        Q("vulnerable", "3", "What does this sign warn about?", new[] { "Pedestrian zone", "Children — school nearby", "Playground closed", "Bus stop" }, 1,
            "Places frequented by children: slow down.", "danger-children"),
        Q("vulnerable", "4", "Minimum lateral gap when overtaking a cyclist?", new[] { "30 cm", "50 cm", "1 m", "There is no rule" }, 2,
            "The law (décret 2-10-420, art. 27) forbids passing a cyclist, moped, pedestrian, rider or animal with less than 1 m to the side."),
        Q("vulnerable", "5", "Can you drive on the pavement to get around a traffic jam?", new[] { "Yes, briefly", "Yes, with hazard lights", "No, never", "Only motorcycles can" }, 2,
            "The pavement belongs to pedestrians."),
        Q("vulnerable", "6", "You turn right into a side street where pedestrians are crossing. You…", new[] { "Have priority", "Give way to them", "Sound the horn", "Pass behind them quickly" }, 1,
            "When turning, give way to pedestrians crossing the road you enter."),

        // ---------------- emergency
        Q("emergency", "1", "You hear a siren behind you and see an ambulance with flashing lights. You…", new[] { "Keep your speed", "Move as far right as safely possible and slow down", "Brake hard immediately", "Follow it to go faster" }, 1,
            "Make way calmly: move right, slow down or stop."),
        Q("emergency", "2", "Emergency number for the Gendarmerie Royale (outside towns)?", new[] { "15", "19", "177", "112" }, 2,
            "177 Gendarmerie, 19 Police, 15 Protection civile."),
        Q("emergency", "3", "Which number calls the Protection civile (fire service and ambulances)?", new[] { "15", "19", "177", "110" }, 0,
            "15 is the Protection civile."),
        Q("emergency", "4", "Your car breaks down on the road. Where do you place the warning triangle?", new[] { "On the roof", "About 30 m behind the vehicle", "Right next to the car", "In front of the car" }, 1,
            "Around 30 m behind (further on fast roads) so others are warned in time."),
        Q("emergency", "5", "The order of actions at an accident is…", new[] { "Help, Alert, Protect", "Protect, Alert, Help", "Alert, Help, Protect", "Help, Protect, Alert" }, 1,
            "First protect the scene, then alert the services, then help the victims."),
        Q("emergency", "6", "An injured motorcyclist lies on the road. You should…", new[] { "Remove his helmet", "Not move him unless there is immediate danger", "Give him water", "Drive him to hospital yourself" }, 1,
            "Do not move an injured person (or remove a helmet) unless there is an immediate danger."),

        // ---------------- safety
        Q("safety", "1", "What is the legal blood-alcohol limit for drivers in Morocco?", new[] { "0.0 g/l", "0.2 g/l", "0.5 g/l", "0.8 g/l" }, 1,
            "0.2 g/l — in practice, don't drink at all before driving."),
        Q("safety", "2", "Using a hand-held phone while driving is…", new[] { "Allowed at red lights", "Allowed under 30 km/h", "Forbidden", "Allowed for short calls" }, 2,
            "Hand-held phone use while driving is forbidden."),
        Q("safety", "3", "Who must wear a seat belt?", new[] { "Only the driver", "Driver and front passenger only", "All occupants", "Only outside towns" }, 2,
            "The seat belt is compulsory for every occupant."),
        Q("safety", "4", "May a 7-year-old child sit in the front passenger seat?", new[] { "Yes", "Yes, with a belt", "No, children under 10 travel in the back", "Only in town" }, 2,
            "Children under 10 must not sit in the front."),
        Q("safety", "5", "On a long journey you should take a break…", new[] { "Every 2 hours", "Every 5 hours", "Only when you feel tired", "Never, to arrive earlier" }, 0,
            "Take a break at least every two hours."),
        Q("safety", "6", "Refusing an alcohol test is…", new[] { "Your right", "Punished like a positive test", "Only a warning", "Allowed if you have not drunk" }, 1,
            "Refusal is punished like driving under the influence."),
    };

    public static IEnumerable<Question> ForLesson(string id) => All.Where(q => q.LessonId == id);
}
