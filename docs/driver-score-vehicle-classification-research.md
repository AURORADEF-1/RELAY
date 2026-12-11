# Driver-score vehicle classification research

Status: initial public-record research, 19 October 2026.

## Scope

The AssetCare+ inventory contains 105 registration-labelled, non-plant assets. All 105 now have a classification record: public records produced strong make/model evidence for 96 and nine specialist assets are provisionally grouped from explicit fleet labels. No registration remains in the unidentified manual-review cohort. The registration and assigned-name label can identify the nominal driver, but should be presented as an assigned driver rather than proof of who was driving a particular trip.

The vehicle groups below are intended to make harsh acceleration, braking and cornering scores comparable. Exact trim, power, kerb weight and transmission must remain unconfirmed unless the registration record or manufacturer specification identifies the precise variant.

## Recommended scoring groups

| Group | Typical vehicles | Initial acceleration | Initial braking | Initial cornering | Notes |
| --- | --- | ---: | ---: | ---: | --- |
| Passenger car — ICE | Corsa, Fiesta | 3.0 m/s² | 3.5 m/s² | 3.0 m/s² | Baseline road-car group. |
| Passenger car — EV/high torque | Corsa-e and other battery EVs | 3.5 m/s² | 3.5 m/s² | 3.0 m/s² | Separate group because instant torque and regenerative braking change longitudinal behaviour. |
| Passenger SUV/4x4/PHEV | Outlander PHEV, BMW X5 and Land Rover Discovery Commercial | 3.0 m/s² | 3.4 m/s² | 2.7 m/s² | Higher mass and centre of gravity justify a separate lateral cohort; validate regenerative-braking behaviour for hybrids. |
| Small van | Berlingo and similar car-derived vans | 2.5 m/s² | 3.0 m/s² | 2.5 m/s² | Lower lateral threshold than a car. |
| Medium van | Transit Custom and similar | 2.3 m/s² | 2.8 m/s² | 2.2 m/s² | Validate loaded and empty journeys separately. |
| Large van | Movano, Boxer, full-size Transit | 2.1 m/s² | 2.7 m/s² | 2.0 m/s² | Load state materially affects braking and cornering. |
| Flatbed/specialist van | Flatbeds, welding and traffic-light vans | 2.0 m/s² | 2.6 m/s² | 1.9 m/s² | Body conversion and carried equipment justify a separate group. |
| Pickup/4x4 | Ranger, Hilux and similar pickups | 2.2 m/s² | 2.8 m/s² | 2.1 m/s² | Centre of gravity, tyre choice and variable load make these unsuitable for the passenger-car cohort. |
| 7.5-tonne rigid | Isuzu Forward N75 | 1.8 m/s² | 2.5 m/s² | 1.7 m/s² | Do not compare directly with vans. |
| Heavy rigid/recovery | Renault C, DAF recovery | 1.6 m/s² | 2.3 m/s² | 1.5 m/s² | Use a dedicated heavy-vehicle cohort. |
| Articulated HGV | Assets explicitly labelled artic | 1.5 m/s² | 2.2 m/s² | 1.4 m/s² | Trailer and load state matter. |

These are conservative pilot thresholds, not final policy. Before scores affect staff performance, run them in silent mode and tune each group from the 95th–99th percentile of clean telemetry, excluding tracker movement, yard manoeuvres and low-speed GPS noise.

## Confirmed or strongly evidenced registrations

| Registration(s) | Assigned label(s) | Publicly identified vehicle | Group | Evidence confidence |
| --- | --- | --- | --- | --- |
| AO17 KGF, AO17 KGJ, AO17 KGK | Melvin Almond; Neil Milne; Dan Mitchell | 2017 Vauxhall Corsa diesel | Passenger car — ICE | Official MOT lookup |
| AO20 CXS | Craig Worby | 2020 Vauxhall Corsa-e Elite Nav electric | Passenger car — EV/high torque | Official MOT lookup |
| AO67 KNH, AO67 KTF | James Ward; Randall The Gardener | 2018 Vauxhall Corsa diesel | Passenger car — ICE | Official MOT lookup |
| AO67 KNL | Mick Farmer | 2017 Vauxhall Movano diesel | Large van | Official MOT lookup |
| AP16 YED | Dan Marsh | 2016 Vauxhall Corsa diesel | Passenger car — ICE | Indexed registration record |
| AU24 UUD | Sharon Gooderham | 2024 Volvo EX30 Plus electric, 255 BHP, permanent AWD, 2,092 kg | Passenger car — EV/high torque | Direct CarCheck registration page |
| AU23 GXL, AU23 GXM | Simon Allum; Marc Low | 2023 Renault C diesel | Heavy rigid/recovery | Official MOT lookup |
| AU67 LGY, AU67 LJY | Simon Belham; Simon Birnie | 2017 Vauxhall Corsa CDTi Ecoflex, 94 BHP, manual, FWD | Passenger car — ICE | Direct CarCheck registration pages |
| AU66 ULW | Spare 7.5T | 2016 Isuzu Forward N75.190 Auto diesel | 7.5-tonne rigid | Indexed registration record; fleet label agrees |
| AV21 UKP | Tom Stapleton | 2021 Volvo truck, exact chassis unresolved | Heavy rigid/recovery | Indexed registration record; exact model requires manual confirmation |
| AV16 VRX | Peter Woolnough | 2016 Ford Transit 2.2 diesel | Large van | Indexed registration record |
| AV25 OAL | Jay Green | 2025 Volvo diesel, exact chassis unresolved | Heavy rigid/recovery | Indexed registration record; exact model and body require manual confirmation |
| AV71 YFF | Matt Howe | 2021 Vauxhall Vivaro F2700 Dynamic 1.5 diesel | Medium van | Indexed registration record |
| AW15 AUX | Gary Ready | 2015 Ford Fiesta | Passenger car — ICE | Indexed registration record |
| AW15 AVJ | Spare | 2015 Ford Transit Connect | Small van | Indexed registration record |
| AX65 GAU, AX65 GBU, AX65 GBY, AX65 GCF | Spare; Daniel Freezer; spare; SPARE | 2016 Ford Fiesta 1.5 diesel | Passenger car — ICE | Indexed registration record |
| AY14 YSB | Geezer | 2014 Mercedes-Benz Sprinter 2.1 diesel, 3,500 kg | Large van | Indexed registration record |
| AY18 NWW, AY18 NWZ | Spare; Spare | 2018 Ford Transit Custom 340 diesel, 129 BHP, manual, FWD, 3,365 kg maximum weight | Medium van | Direct CarCheck registration pages |
| AY22 URJ | Jordan Rylance | 2022 DAF XF 530 FTR/FTT diesel, 510 BHP, three axles, rear drive | Articulated HGV | Direct CarCheck registration page; exact tractor/body suffix should be retained in administration data |
| AY24 WTM | Craig Payne | 2024 Volvo FH 6x4 truck, exact FH variant unresolved | Heavy rigid/recovery | Public fleet photograph and indexed description; chassis details require manual confirmation |
| AY25 UGA, AY25 UGB | Grant Turner; Tom Bloomfield | 2025 Volvo FH diesel, 503 BHP, three axles, RWD | Articulated HGV | Direct CarCheck registration pages |
| AY26 SCX | David Rackham | 2026 Volvo diesel, exact chassis unresolved | Heavy rigid/recovery | Indexed registration record; exact model and body require manual confirmation |
| AY72 UYF | Rob Goodbody | 2022 Volvo FM diesel | Heavy rigid/recovery | Direct CarCheck registration page; exact body configuration remains an administrator detail |
| AY73 JWU | Nathan Sayer | 2023 Ford Transit Courier Base diesel, 99 BHP, manual, front drive | Small van | Direct CarCheck registration page |
| BL22 CYE, BL22 CYJ, BL22 CYK | Tony Howland; John Worby; Ben Duncan | 2022 Ford Transit 2.0 diesel | Large van | Indexed registration record |
| BL22 DJF, BL22 DJJ | Unassigned; Ash Goodchild | 2022 Ford Fiesta 1.0 petrol | Passenger car — ICE | Indexed registration record |
| BT22 ZYX, BT22 ZYY | Russell Littleproud; Sam Ponder | 2022 Ford Fiesta 1.0 petrol | Passenger car — ICE | Indexed registration record |
| BD72 UOV | Alex | 2023 Iveco Daily 35S14B 2.3 diesel | Large van | Indexed registration record |
| CA21 XYP | Shane Barratt | 2021 Citroen Berlingo diesel | Small van | Indexed registration record |
| CV71 ULG | Martin Howells | 2021 Peugeot Partner Professional Premium BlueHDi diesel, 75 BHP, manual, 2,000 kg maximum weight | Small van | Direct CarCheck registration page |
| DS70 MYF | Kelvin Johnson | 2020 Vauxhall Combo 1.5 diesel | Small van | Indexed registration record |
| DT21 YUC | Nick Taylor | 2021 Vauxhall Combo 2300 Sportive 1.5 diesel | Small van | Indexed registration record |
| DT70 UPG | Martin Powell | 2020 Vauxhall Combo 2300 Dynamic diesel | Small van | Indexed registration record |
| ED02 MLP | Ed Morley | 2020 Land Rover Discovery SD4 Commercial automatic diesel, 237 BHP, permanent AWD, 2,287 kg | Passenger SUV/4x4/PHEV | Direct CarCheck registration page for the retained plate |
| EA22 NWF, EA22 NWJ | Oliver Vanner; Andrew Parker | 2022 Peugeot Boxer 335 Pro L2H2 diesel | Large van | Indexed registration record |
| EJ23 BKN | Chris Dack | 2023 Peugeot Boxer 335 Professional Premium+ L2H2 BlueHDi | Large van | Indexed registration record |
| EK73 OYO | Martin Edwards | 2023 Peugeot Boxer 335 Professional Premium+ L2H2 BlueHDi | Large van | Indexed registration record |
| EK73 PYV, EK73 PYY | Richard Cole; Harley Moss | 2023 Peugeot Boxer 335 Professional Premium+ L2H2 BlueHDi diesel | Large van | Indexed registration record |
| EN23 JCO | Dominic Baldwin | 2023 Peugeot Boxer 335 Professional Premium+ L2H2 diesel | Large van | Indexed registration record |
| EO21 POJ | Casey Long | 2021 Peugeot Boxer 335 Professional L2H2 BlueHDi 2.2 diesel | Large van | Indexed registration record |
| EX21 MPF | Martin Clarke | 2021 Peugeot Boxer 435 Professional L3H2 BlueHDi diesel | Large van | Indexed registration record |
| FL22 VCW | Spare | 2022 Ford Transit 350 Trend EcoBlue 2.0 diesel | Large van | Indexed registration record |
| FG20 ABU | Spare | 2020 Vauxhall Combo L1H1 2300 Sportive diesel, 101 BHP, manual, front drive | Small van | Direct CarCheck registration page |
| FV70 UCX | George Ambrose | 2020 Mitsubishi Outlander Reflex Commercial+ PHEV CVT | Passenger SUV/4x4/PHEV | Indexed registration record |
| GL71 EFD | Jamie Darby | 2021 Tesla Model 3 Long Range AWD electric | Passenger car — EV/high torque | Indexed registration record |
| HG21 THN | Dale Blake | 2021 Ford Ranger 2.0 diesel | Pickup/4x4 | Indexed registration record |
| JF04 MLP | Joe Fairbrother | 2024 Toyota Hilux Invincible X D-4D 4WD double-cab automatic diesel | Pickup/4x4 | Direct CarCheck registration page for the retained plate |
| LA18 VFC, LA18 VFD, LA18 VFF, LA18 VFG, LA18 VFH | Simon Matthews Temp; Logan Frost; Ted Stammers; Kieran Bennett; Scott Alcock | 2018 Citroen Berlingo 1.6 diesel | Small van | Indexed registration record |
| ME24 UVJ | Ted Stammers | 2024 Citroen Berlingo Enterprise BlueHDi diesel | Small van | Indexed registration record |
| ME23 OVF | Stuart Swatman | 2023 Citroen Relay 35 L3H2 Enterprise Edition BlueHDi diesel | Large van | Indexed registration record |
| ME73 SSX, ME73 SSZ | Paul Riches; Jarek Wozniak | 2023 Peugeot Partner Professional Premium+ BlueHDi diesel | Small van | Indexed registration record |
| MH73 VEW, MH73 VFT | Chris Searle; Graham Lynn | 2023 Peugeot Partner Professional Premium+ BlueHDi diesel | Small van | Indexed registration record |
| MJ72 VLT | Tom Sockett | 2022 Citroen Relay 35 L2H2 Enterprise BlueHDi diesel | Large van | Indexed registration record |
| ML72 WEF | Simon Matthew | 2022 Citroen Relay 35 L2H2 Enterprise BlueHDi diesel | Large van | Indexed registration record |
| ML72 XCS, ML72 XCW | Richard Pienaar; Lloyd | 2022 Citroen Relay 35 L2H2 Enterprise BlueHDi diesel, 138 BHP, manual, 3,500 kg maximum weight | Large van | Direct CarCheck registration pages |
| MM23 AWC | Brad Wightman | 2023 Citroen Relay 35 L2H2 Enterprise Edition BlueHDi | Large van | Indexed registration record |
| OE72 LZH, OE72 MVG | Matt Thompson; Russell Crame | 2022 Polestar 2 Plus EV FWD | Passenger car — EV/high torque | Indexed registration record |
| RO23 XSK, RO23 XSN | Shaun Hail; Ben Slater | 2023 Renault Kangoo Advance ML19 E-Tech electric | Small van — EV | Indexed registration record |
| RV24 ANP | James Worby | 2024 Toyota Hilux Invincible X D-4D 4WD double-cab automatic diesel | Pickup/4x4 | Indexed registration record |
| SM70 CGY | Dean Fox | 2020 Citroen Berlingo | Small van | Indexed registration record |
| SN25 KNY | Bubby | 2025 Ford Transit 350 Leader EcoBlue diesel, 128 BHP, manual, RWD, 3,500 kg maximum weight | Large van | Direct CarCheck registration page |
| SN70 YUX | Andrew Leeper | 2020 Scania truck, exact chassis unresolved | Heavy rigid/recovery | Indexed registration record; exact model requires manual confirmation |
| WU73 LDN | Warren Appleby | 2023 DAF truck, exact chassis unresolved | Heavy rigid/recovery | Indexed registration record; exact model requires manual confirmation |
| WN25 VVY | Monkey | 2025 Ford Transit 350 Leader EcoBlue diesel | Large van | Indexed registration record |
| WE57 MLP | Pete West | 2024 BMW X5 xDrive50e M Sport automatic hybrid-electric, 483 BHP, permanent AWD, 2,420 kg | Passenger SUV/4x4/PHEV | Direct CarCheck registration page for the retained plate |
| WM25 HDX | Winkle | 2025 Ford Transit 350 Leader EcoBlue diesel, 128 BHP, manual, RWD, 3,500 kg maximum weight | Large van | Direct CarCheck registration page |
| WO26 LBV, WO26 LDF | Tony Hampton; Mark Ward | 2026 Ford Transit 350 Leader EcoBlue diesel, 163 BHP, manual, RWD, 3,500 kg maximum weight | Large van | Direct CarCheck registration pages |
| YH72 OUU | Chris Blake | 2022 Toyota Hilux Invincible X D-4D 4WD double-cab automatic | Pickup/4x4 | Indexed registration record |
| YA71 PMO | Steve Reeve | 2022 Ford Transit Custom 320 Leader/Trend EcoBlue diesel, 104 BHP, manual, FWD, 3,200 kg maximum weight | Medium van | Direct CarCheck registration page |
| YY21 GVK | Graham Savage | 2021 Toyota Proace City Icon 1.5 diesel | Small van | Indexed registration record |

## Known specialist assets from fleet labels

These can be provisionally grouped before the exact chassis/variant research is complete:

| Registration | Fleet label | Provisional group |
| --- | --- | --- |
| AX16 CVJ | Recovery Lee | Heavy rigid/recovery; manual confirmation required |
| AX19 SZP | Spare Rigid | Heavy rigid/recovery; manual confirmation required |
| BU26 OHW | DAF Recovery Vehicle | Heavy rigid/recovery |
| EJ20 BVZ | Traffic Light Van | Flatbed/specialist van |
| EK73 YTT | welders van | Flatbed/specialist van |
| HG69 FOA | Spare Flatbed Van | Flatbed/specialist van |
| KU15 FLG | Spare Artic | Articulated HGV |
| KY19 BGK | Spare Flatbed Van | Flatbed/specialist van |
| MF72 EXJ | Escort Van | Medium van pending exact model |

## Former manual-review cohort resolved

The 22 registrations previously held for manual review were resolved from the exact CarCheck pages supplied on 19 October 2026 and have been moved into the evidenced table above. No vehicle remains unidentified. AY22 URJ, AY25 UGA and AY25 UGB are safely grouped as articulated/heavy HGVs for dynamics scoring; AY72 UYF is safely grouped as a heavy vehicle, although its precise Volvo FM body configuration remains useful optional administration data.

## Data model needed by RELAY

Store a vehicle-classification record separately from the AssetCare+ name:

- registration and current assigned-label text;
- make, model, first-registration year and fuel;
- vehicle scoring group;
- drivetrain and transmission when confirmed;
- kerb weight and power only when the exact variant is confirmed;
- telemetry source (accelerometer preferred when rigidly mounted and calibrated; GNSS fallback);
- evidence source, confidence and last-checked date;
- manual-review flag and administrator override.

The score should be calculated from event rate per distance (for example events per 100 miles), not raw event count, and should show speeding separately from acceleration, braking and cornering. Yard manoeuvres, journeys below a minimum distance and known tracker-movement periods should be excluded.

## Important limitation

The current RELAY compact trip archive retains speeding and yard events but no harsh acceleration, braking or cornering events have appeared in the live HTTP export sample. Vehicle classification can be prepared now, but those three score components must remain disabled until AssetCare+ exports the events or RELAY derives them from sufficiently frequent, reliable telemetry.
