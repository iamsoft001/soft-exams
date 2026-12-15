
INSERT INTO public.institutions
    (name, institution_type, ownership, state, active)
VALUES
    ('ABRAHAM ADESANYA POLYTECHNIC, IJEBU-IGBO, OGUN STATE', 'polytechnic', NULL, 'Ogun', true),
    ('AMBROSE ALLI UNIVERSITY, EKPOMA, EDO STATE', 'university', NULL, 'Edo', true),
    ('ADEKUNLE AJASIN UNIVERSITY, AKUNGBA-AKOKO, ONDO STATE', 'university', NULL, 'Ondo', true),
    ('ABIA STATE POLYTECHNIC, ABA, ABIA STATE', 'polytechnic', NULL, 'Abia', true),
    ('ABIA STATE UNIVERSITY, UTURU, ABIA STATE', 'university', NULL, 'Abia', true),
    ('AHMADU BELLO UNIVERSITY, ZARIA, KADUNA STATE', 'university', NULL, 'Kaduna', true),
    ('AHMADU BELLO UNIVERSITY OPEN & DISTANCE LEARNING PROGRAMME, ZARIA, KADUNA STATE', 'university', NULL, 'Kaduna', true),
    ('AFE BABALOLA UNIVERSITY, ADO-EKITI, EKITI STATE', 'university', NULL, 'Ekiti', true),
    ('UNIVERSITY OF ABUJA, GWAGWALADA, ABUJA, FCT', 'university', NULL, 'FCT', true),
    ('AHMADU BELLO UNIVERSITY TEACHING HOSPITAL, ZARIA, KADUNA STATE', 'other', NULL, 'Kaduna', true),
    ('ACHIEVERS UNIVERSITY, OWO, ONDO STATE', 'university', NULL, 'Ondo', true),
    ('ABIA STATE COLLEGE OF HEALTH SCIENCES AND MANAGEMENT TECHNOLOGY, ABA, ABIA STATE', 'monotechnic', NULL, 'Abia', true),
    ('ALHIKMA COLLEGE OF EDUCATION, ANKPA, KOGI STATE', 'college_of_education', NULL, 'Kogi', true),
    ('ADECOM COLLEGE OF BUSINESS AND MANAGEMENT STUDIES, IBADAN, OYO STATE', 'monotechnic', NULL, 'Oyo', true),
    ('ADESHINA COLLEGE OF EDUCATION, SHARE, KWARA STATE', 'college_of_education', NULL, 'Kwara', true),
    ('ADEYEMI COLLEGE OF EDUCATION, ONDO, ONDO STATE', 'college_of_education', NULL, 'Ondo', true),
    ('ADEYEMI COLLEGE OF EDUCATION, ONDO STATE. (AFFL TO OAU, ILE-IFE)', 'college_of_education', NULL, 'Ondo', true),
    ('ADAMAWA STATE UNIVERSITY, MUBI, ADAMAWA STATE', 'university', NULL, 'Adamawa', true),
    ('ADMIRALTY UNIVERSITY OF NIGERIA, IBUSA, DELTA STATE', 'university', NULL, 'Delta', true),
    ('AIR FORCE INSTITUTE OF TECHNOLOGY (ND), KADUNA, KADUNA STATE', 'monotechnic', NULL, 'Kaduna', true)
ON CONFLICT (name) DO NOTHING;
