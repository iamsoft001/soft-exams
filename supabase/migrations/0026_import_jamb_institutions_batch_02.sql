
INSERT INTO public.institutions
    (name, institution_type, ownership, state, active)
VALUES
    ('AIR FORCE INSTITUTE OF TECHNOLOGY, KADUNA, KADUNA STATE', 'polytechnic', NULL, 'Kaduna', true),
    ('ABDU GUSAU POLYTECHNIC, TALATA-MAFARA, ZAMFARA STATE', 'polytechnic', NULL, 'Zamfara', true),
    ('COLLEGE OF EDUCATION, AGBOR, DELTA STATE', 'college_of_education', NULL, 'Delta', true),
    ('COLLEGE OF EDUCATION, AGBOR, DELTA STATE. (AFFL TO DELTA STATE UNIV, ABRAKA)', 'college_of_education', NULL, 'Delta', true),
    ('AGZ COLLEGE OF EDUCATION, BAJOGA, GOMBE STATE', 'college_of_education', NULL, 'Gombe', true),
    ('ARABIC AND ISLAMIC COLLEGE OF EDUCATION, POTISKUM, YOBE STATE', 'college_of_education', NULL, 'Yobe', true),
    ('AJAYI CROWTHER UNIVERSITY, OYO, OYO STATE', 'university', NULL, 'Oyo', true),
    ('AJAYI POLYTECHNIC, ADO/IKERE EXPRESS WAY, IKERE-EKITI, EKITI STATE', 'polytechnic', NULL, 'Ekiti', true),
    ('CROSS RIVER STATE COLLEGE OF EDUCATION, AKAMKPA, CROSS RIVER STATE', 'college_of_education', NULL, 'Cross River', true),
    ('CROSS RIVER STATE COL. OF EDU, AKAMKPA, (AFFL TO UNI CALABAR), CROSS RIVER STATE', 'college_of_education', NULL, 'Cross River', true),
    ('AKWA IBOM STATE COLLEGE OF ARTS AND SCIENCE NUNG, UKIM, AKWA IBOM STATE', 'polytechnic', NULL, 'Akwa Ibom', true),
    ('AMINU KANO COLLEGE OF ISLAMIC AND LEGAL STUDIES, KANO, KANO STATE', 'other', NULL, 'Kano', true),
    ('AMINU KANO TEACHING HOSPITAL, SCHOOL OF HEALTH INFO MANAGEMENT, KANO, KANO STATE', 'monotechnic', NULL, 'Kano', true),
    ('AKWA-IBOM STATE POLYTECHNIC, IKOT-OSURUA, AKWA IBOM STATE', 'polytechnic', NULL, 'Akwa Ibom', true),
    ('AKWA-IBOM STATE COLLEGE OF EDUCATION, AFAHA-NSIT, AKWA IBOM STATE', 'college_of_education', NULL, 'Akwa Ibom', true),
    ('AKWA IBOM STATE COLLEGE OF EDU, AFAHA-NSIT (AFFL TO UNI UYO), AKWA IBOM STATE', 'college_of_education', NULL, 'Akwa Ibom', true),
    ('AKWA IBOM STATE UNIVERSITY, IKOT-AKPADEN, AKWA IBOM STATE', 'university', NULL, 'Akwa Ibom', true),
    ('COLLEGE OF EDUCATION, AKWANGA, NASARAWA STATE', 'college_of_education', NULL, 'Nasarawa', true),
    ('AL-HIKMAH UNIVERSITY, ILORIN, KWARA STATE', 'university', NULL, 'Kwara', true),
    ('AL-IBADAN COLLEGE OF EDUCATION, IBADAN, OYO STATE', 'college_of_education', NULL, 'Oyo', true)
ON CONFLICT (name) DO NOTHING;
