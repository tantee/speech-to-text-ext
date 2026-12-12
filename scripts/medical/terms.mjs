// The source list for the medical term pack: what is written in a Thai hospital note, and how it is said.
//
// Each entry: [written form, kind, Thai spellings of how it is said]. The first spelling is what the speech
// synthesiser reads aloud; every spelling is also a replacement (the model may write any of them). For letter
// abbreviations the spelling is made from the letters (spell() below) unless one is given.
//
// Kinds: 'abbr' (said letter by letter), 'term' (English clinical word said in Thai), 'drug', 'unit'.
// Left out on purpose, because the Thai spelling is also an everyday word or means something else in speech:
// เอซี (AC: air conditioner), พีซี (PC: computer), ซีซี (CC: also the unit cc), เพลต/เพลท (Plt: also a bone plate),
// ฟาสต์ (FAST: fast food), แมส (mass: also a face mask), ช็อก (shock: also "shocked"), and Thai words with their own
// place in a Thai note: ไมเกรน, มาลาเรีย, เกาต์, คีโม, ซีซาร์.
// Everything here is generic vocabulary. The sentences at the end are made up: no real patient, no real record.

/** How Thai clinicians say each Latin letter and digit. */
const LETTER = {
  a: 'เอ', b: 'บี', c: 'ซี', d: 'ดี', e: 'อี', f: 'เอฟ', g: 'จี', h: 'เอช', i: 'ไอ', j: 'เจ', k: 'เค', l: 'แอล', m: 'เอ็ม',
  n: 'เอ็น', o: 'โอ', p: 'พี', q: 'คิว', r: 'อาร์', s: 'เอส', t: 'ที', u: 'ยู', v: 'วี', w: 'ดับเบิลยู', x: 'เอ็กซ์', y: 'วาย', z: 'แซด',
  1: 'วัน', 2: 'ทู', 3: 'ทรี', 4: 'โฟร์', 5: 'ไฟว์',
};
export const spell = (w) => [...w.toLowerCase()].filter((c) => LETTER[c]).map((c) => LETTER[c]).join('');

const abbr = (w, ...say) => [w, 'abbr', say.length ? say : [spell(w)]];
const term = (w, ...say) => [w, 'term', say];
const drug = (w, ...say) => [w, 'drug', say];

export const TERMS = [
  // ---- places and services
  abbr('OPD'), abbr('IPD'), abbr('ER'), abbr('ICU'), abbr('CCU'), abbr('NICU', 'นิคยู', 'เอ็นไอซียู'), abbr('PICU', 'พิคยู', 'พีไอซียู'),
  abbr('OR', 'โออาร์'), abbr('EMS'), abbr('ED', 'อีดี'), abbr('LR', 'แอลอาร์'), abbr('ARI', 'เออาร์ไอ'),
  // ---- vital signs and bedside
  abbr('BP'), abbr('HR'), abbr('PR'), abbr('RR'), abbr('BT', 'บีที'), abbr('SpO2', 'เอสพีโอทู', 'สปอทู'), abbr('O2 sat', 'โอทูแซท', 'โอทูแซต'),
  abbr('BW', 'บีดับเบิลยู'), abbr('BMI'), abbr('GCS'), abbr('V/S', 'วีเอส'), abbr('I/O', 'ไอโอ'), abbr('DTX'), abbr('CBG', 'ซีบีจี'),
  abbr('MAP', 'เอ็มเอพี'), abbr('CVP'), abbr('E4V5M6', 'อีโฟร์วีไฟว์เอ็มซิกซ์'),
  // ---- orders, routes, frequency
  abbr('NPO'), abbr('PRN'), abbr('BID'), abbr('TID'), abbr('QID'), abbr('HS'), abbr('OD', 'โอดี'), abbr('PO'), abbr('IV'),
  abbr('IM'), abbr('SC'), abbr('SL'), abbr('STAT', 'สแตท', 'สแตต'), abbr('ATB', 'เอทีบี'),
  abbr('IVF', 'ไอวีเอฟ'), abbr('NSS'), abbr('D5W', 'ดีไฟว์ดับเบิลยู'), abbr('D5NSS', 'ดีไฟว์เอ็นเอสเอส'), abbr('RLS', 'อาร์แอลเอส'),
  abbr('LRS', 'แอลอาร์เอส'), abbr('KVO', 'เควีโอ'), abbr('ORS', 'โออาร์เอส'), abbr('DNR'), abbr('CPR'), abbr('ACLS'),
  abbr('ETT', 'อีทีที'), abbr('NG tube', 'เอ็นจีทูป'), abbr('NGT', 'เอ็นจีที'), abbr('ICD', 'ไอซีดี'), abbr('CVC'),
  abbr('PICC', 'พีไอซีซี'), abbr('HFNC', 'เอชเอฟเอ็นซี'), abbr('NIV', 'เอ็นไอวี'), abbr('CPAP', 'ซีแพพ', 'ซีแพป'),
  abbr('BiPAP', 'ไบแพพ', 'ไบแพป'), abbr('ADL', 'เอดีแอล'), abbr('D/C', 'ดีซี'), abbr('F/U', 'เอฟยู'), abbr('Dx', 'ดีเอ็กซ์'),
  abbr('Rx', 'อาร์เอ็กซ์'), abbr('Hx', 'เอชเอ็กซ์'), abbr('PE', 'พีอี'), abbr('PI', 'พีไอ'), abbr('PMH', 'พีเอ็มเอช'),
  // ---- labs
  abbr('CBC'), abbr('BUN'), abbr('Cr', 'ซีอาร์'), abbr('LFT'), abbr('HbA1c', 'เอชบีเอวันซี'), abbr('FBS'), abbr('WBC'), abbr('RBC'),
  abbr('Hb', 'เอชบี'), abbr('Hct', 'เอชซีที'), abbr('PT', 'พีที'), abbr('PTT', 'พีทีที'), abbr('INR'),
  abbr('AST'), abbr('ALT'), abbr('ALP'), abbr('SGOT', 'เอสจีโอที'), abbr('SGPT', 'เอสจีพีที'), abbr('ESR'), abbr('CRP'),
  abbr('TSH'), abbr('FT4', 'เอฟทีโฟร์'), abbr('BNP'), abbr('CK-MB', 'ซีเคเอ็มบี'), abbr('ABG', 'เอบีจี'), abbr('VBG', 'วีบีจี'),
  abbr('U/A', 'ยูเอ'), abbr('E\'lyte', 'อีไลต์', 'อีไลท์'), abbr('H/C', 'เอชซี'), abbr('U/C', 'ยูซี'),
  term('creatinine', 'ครีเอตินีน', 'ครีเอทินีน'), term('troponin', 'โทรโปนิน'), term('lactate', 'แลคเตต', 'แล็กเตต'),
  abbr('HBsAg', 'เอชบีเอสเอจี'), abbr('Anti-HIV', 'แอนตี้เอชไอวี'), abbr('LDL', 'แอลดีแอล'), abbr('HDL', 'เอชดีแอล'),
  abbr('eGFR', 'อีจีเอฟอาร์'), abbr('TG', 'ทีจี'), abbr('UPT', 'ยูพีที'), abbr('AFB', 'เอเอฟบี'), abbr('NS1', 'เอ็นเอสวัน'),
  // ---- imaging and tests
  abbr('CT'), abbr('MRI'), abbr('EKG'), abbr('ECG'), abbr('CXR', 'ซีเอ็กซ์อาร์'), abbr('KUB', 'เคยูบี'), abbr('EEG'), abbr('EMG'),
  abbr('Echo', 'เอคโค่', 'เอ็คโค่'), abbr('EGD', 'อีจีดี'), abbr('CTA', 'ซีทีเอ'), abbr('MRA', 'เอ็มอาร์เอ'),
  abbr('U/S', 'อัลตราซาวด์', 'อัลตร้าซาวด์'),
  // ---- diagnoses said as letters
  abbr('HT', 'เอชที'), abbr('DM', 'ดีเอ็ม'), abbr('DLP', 'ดีแอลพี'), abbr('CHF'), abbr('COPD'), abbr('CKD'), abbr('ESRD'), abbr('MI'),
  abbr('STEMI', 'สเต็มมี่', 'สเตมี'), abbr('NSTEMI', 'เอ็นสเต็มมี่', 'เอ็นสเตมี'), abbr('ACS'), abbr('AF', 'เอเอฟ'), abbr('CAD'),
  abbr('CVA'), abbr('TIA'), abbr('AKI'), abbr('DKA'), abbr('UTI'), abbr('URI'), abbr('GERD', 'เกิร์ด'), abbr('DVT'), abbr('ARDS'),
  abbr('TB', 'ทีบี'), abbr('HIV'), abbr('BPH'), abbr('OA', 'โอเอ'), abbr('RA', 'อาร์เอ'), abbr('SLE'), abbr('GI', 'จีไอ'),
  abbr('UGIB', 'ยูจีไอบี'), abbr('LGIB', 'แอลจีไอบี'), abbr('AGE', 'เอจีอี'), abbr('CA', 'ซีเอ'), abbr('ICH', 'ไอซีเอช'),
  abbr('SAH', 'เอสเอเอช'), abbr('HCC', 'เอชซีซี'), abbr('PPH', 'พีพีเอช'), abbr('GDM', 'จีดีเอ็ม'), abbr('PROM', 'พีอาร์โอเอ็ม'),
  abbr('OSA', 'โอเอสเอ'), abbr('PAD', 'พีเอดี'),

  // ---- English clinical words said in Thai
  term('hypertension', 'ไฮเปอร์เทนชั่น', 'ไฮเปอร์เทนชัน'), term('hypotension', 'ไฮโปเทนชั่น', 'ไฮโปเทนชัน'),
  term('diabetes', 'ไดอะบีทีส', 'ไดอะบีตีส'), term('pneumonia', 'นิวโมเนีย'), term('sepsis', 'เซปซิส', 'เซ็ปซิส', 'ซีปซิส'),
  term('septic shock', 'เซปติกช็อก', 'เซ็ปติกช็อก'), term('fever', 'ฟีเวอร์'), term('dyspnea', 'ดิสเนีย', 'ดิสพนีอา', 'ดิสนีอา'),
  term('cellulitis', 'เซลลูไลติส', 'เซลลูไลทิส'), term('fracture', 'แฟรกเจอร์', 'แฟรคเจอร์', 'แฟคเจอร์'),
  term('appendicitis', 'แอพเพนดิไซติส', 'อะเพนดิไซติส', 'แอปเพนดิไซติส'), term('stroke', 'สโตรก', 'สโตรค'),
  term('heart failure', 'ฮาร์ทเฟลเลียร์', 'ฮาร์ตเฟลเลียร์'), term('atrial fibrillation', 'เอเทรียลไฟบริลเลชั่น'),
  term('tachycardia', 'แทคีคาร์เดีย', 'แทคิคาร์เดีย'), term('bradycardia', 'แบรดีคาร์เดีย', 'แบรดิคาร์เดีย'),
  term('hypoglycemia', 'ไฮโปไกลซีเมีย'), term('hyperglycemia', 'ไฮเปอร์ไกลซีเมีย'), term('hyponatremia', 'ไฮโปเนตรีเมีย', 'ไฮโปเนเทรเมีย'),
  term('hypokalemia', 'ไฮโปคาลีเมีย', 'ไฮโปคาเลเมีย'), term('hyperkalemia', 'ไฮเปอร์คาลีเมีย', 'ไฮเปอร์คาเลเมีย'),
  term('anemia', 'อะนีเมีย', 'อนีเมีย'), term('dehydration', 'ดีไฮเดรชั่น', 'ดีไฮเดรชัน'),
  term('gastroenteritis', 'แกสโตรเอนเทอไรติส'), term('diarrhea', 'ไดอะเรีย'), term('edema', 'อีดีมา'), term('ascites', 'แอสไซทีส'),
  term('jaundice', 'จอนดิส'), term('cirrhosis', 'เซอร์โรซิส', 'เซอโรสิส'), term('hepatitis', 'เฮปาไทติส', 'เฮพาไทติส'),
  term('pancreatitis', 'แพนครีเอไทติส'), term('cholecystitis', 'โคลีซิสไทติส', 'โคลีซิสไตติส'),
  term('pyelonephritis', 'ไพอีโลเนฟไรติส'), term('bronchitis', 'บรองไคติส'), term('tuberculosis', 'ทูเบอร์คูโลซิส'),
  term('dengue', 'เดงกี', 'เด็งกี่'), term('leptospirosis', 'เลปโตสไปโรซิส'), term('melioidosis', 'เมลิออยโดซิส', 'เมลิออยโดสิส'),
  term('scrub typhus', 'สครับไทฟัส'), term('seizure', 'ซีเชอร์', 'ซีเซอร์'),
  term('syncope', 'ซินโคปี', 'ซินโคปี้'), term('delirium', 'ดีลีเรียม', 'ดิลีเรียม'), term('dementia', 'ดีเมนเชีย'),
  term('laceration', 'ลาเซอเรชั่น', 'แลซเซอเรชั่น'), term('abscess', 'แอบเซส', 'แอ๊บเซส'), term('gangrene', 'แกงกรีน'),
  term('pleural effusion', 'พลูรัลเอฟฟิวชั่น', 'พลูรอลเอฟฟิวชั่น'), term('pneumothorax', 'นิวโมทอแรกซ์', 'นิวโมโทแรกซ์'),
  term('atelectasis', 'อะเทเลคเทซิส'), term('pulmonary embolism', 'พัลโมนารีเอ็มโบลิซึม'), term('asthma', 'แอสมา', 'แอสม่า'),
  term('hematuria', 'ฮีมาจูเรีย'), term('hemoptysis', 'ฮีมอปไทซิส'), term('hematemesis', 'ฮีมาทีมีซิส'), term('melena', 'เมลีนา'),
  term('tachypnea', 'แทคิพเนีย', 'แทคีพนีอา'), term('crepitation', 'เครปิเตชั่น'), term('wheezing', 'วีซซิ่ง', 'วีสซิ่ง'),
  term('rhonchi', 'รอนไค'), term('murmur', 'เมอร์เมอร์'), term('consolidation', 'คอนโซลิเดชั่น'), term('infiltration', 'อินฟิลเทรชั่น'),
  term('cardiomegaly', 'คาร์ดิโอเมกาลี'), term('intubation', 'อินทูเบชั่น', 'อินทูเบชัน'), term('extubation', 'เอ็กซ์ทูเบชั่น'),
  term('ventilator', 'เวนทิเลเตอร์', 'เวนติเลเตอร์'), term('nebulizer', 'เนบูไลเซอร์'), term('suction', 'ซัคชั่น', 'ซักชั่น'),
  term('cannula', 'แคนนูลา'), term('catheter', 'แคทเทเตอร์', 'แคธีเตอร์'), term('dressing', 'เดรสซิ่ง', 'เดรสซิง'),
  term('debridement', 'ดีบริดเมนต์', 'ดีบริดเม้นท์'), term('admit', 'แอดมิท', 'แอดมิต'), term('discharge', 'ดิสชาร์จ'),
  term('refer', 'รีเฟอร์'), term('consult', 'คอนซัลต์', 'คอนซัลท์'), term('follow up', 'ฟอลโลอัพ', 'ฟอลโลว์อัพ', 'ฟอลโลอัป'),
  term('observe', 'ออบเซิร์ฟ', 'อ๊อบเซิร์ฟ'), term('chest pain', 'เชสต์เพน', 'เชสท์เพน'), term('angina', 'แอนไจนา'),
  term('arrest', 'อะเรสต์'), term('cardiac arrest', 'คาร์ดิแอกอะเรสต์'), term('palpitation', 'พาลพิเทชั่น'),
  term('vertigo', 'เวอร์ติโก'), term('hemiparesis', 'เฮมิพาเรซิส'), term('aphasia', 'อะเฟเซีย'),
  term('urticaria', 'เออร์ทิคาเรีย'), term('anaphylaxis', 'แอนาฟิแล็กซิส', 'อะนาฟิแล็กซิส'), term('allergy', 'แอลเลอร์จี'),
  term('osteoporosis', 'ออสทีโอพอโรซิส'), term('hernia', 'เฮอร์เนีย'), term('hemorrhoid', 'ฮีมอรอยด์'),
  term('cholangitis', 'โคแลงไจติส'), term('peritonitis', 'เพอริโทไนติส'), term('ileus', 'ไอเลียส'), term('obstruction', 'ออบสตรัคชั่น'),
  term('metastasis', 'เมตาสตาซิส'), term('chemotherapy', 'คีโมเทอราพี'), term('biopsy', 'ไบออปซี'), term('lesion', 'ลีชั่น'),
  term('nodule', 'โนดูล'), term('effusion', 'เอฟฟิวชั่น'), term('postpartum', 'โพสต์พาร์ตัม'),
  term('preeclampsia', 'พรีอีแคลมป์เซีย', 'พรีเอคแลมป์เซีย'), term('contraction', 'คอนแทรคชั่น'),

  // ---- drugs (Thai national list of essential medicines and other common ones)
  drug('paracetamol', 'พาราเซตามอล'), drug('ibuprofen', 'ไอบูโพรเฟน'), drug('diclofenac', 'ไดโคลฟีแนค', 'ไดโคลฟีแนก'),
  drug('naproxen', 'นาพรอกเซน'), drug('celecoxib', 'เซเลค็อกซิบ'), drug('tramadol', 'ทรามาดอล'), drug('morphine', 'มอร์ฟีน'),
  drug('pethidine', 'เพทิดีน'), drug('fentanyl', 'เฟนทานิล', 'เฟนตานิล'), drug('codeine', 'โคเดอีน'),
  drug('amoxicillin', 'อะม็อกซีซิลลิน', 'อะมอกซีซิลลิน', 'อะม็อกซี่'), drug('ampicillin', 'แอมพิซิลลิน'),
  drug('cloxacillin', 'คล็อกซาซิลลิน'), drug('dicloxacillin', 'ไดคล็อกซาซิลลิน'), drug('penicillin', 'เพนิซิลลิน', 'เพนนิซิลลิน'),
  drug('ceftriaxone', 'เซฟไตรอะโซน', 'เซฟไตรอาโซน'), drug('cefazolin', 'เซฟาโซลิน'), drug('cefotaxime', 'เซโฟแทกซิม'),
  drug('ceftazidime', 'เซฟตาซิดีม', 'เซฟทาซิดีม'), drug('cephalexin', 'เซฟาเลกซิน', 'เซฟาเล็กซิน'), drug('cefixime', 'เซฟิกซิม'),
  drug('ciprofloxacin', 'ไซโปรฟล็อกซาซิน', 'ซิโปรฟล็อกซาซิน'), drug('levofloxacin', 'ลีโวฟล็อกซาซิน'), drug('norfloxacin', 'นอร์ฟล็อกซาซิน'),
  drug('azithromycin', 'อะซิโทรมัยซิน', 'อะซิโธรมัยซิน'), drug('clarithromycin', 'คลาริโทรมัยซิน'), drug('roxithromycin', 'ร็อกซิโทรมัยซิน'),
  drug('doxycycline', 'ด็อกซีไซคลิน', 'ดอกซีไซคลิน'), drug('metronidazole', 'เมโทรนิดาโซล'), drug('clindamycin', 'คลินดามัยซิน'),
  drug('gentamicin', 'เจนตามัยซิน', 'เจนต้ามัยซิน'), drug('amikacin', 'อะมิคาซิน'), drug('vancomycin', 'แวนโคมัยซิน'),
  drug('meropenem', 'เมอโรพีเนม', 'มีโรพีเนม'), drug('imipenem', 'อิมิพีเนม'), drug('piperacillin/tazobactam', 'ไพเพอราซิลลินทาโซแบคแทม', 'ทาโซซิน'),
  drug('co-trimoxazole', 'โคไตรม็อกซาโซล'), drug('nitrofurantoin', 'ไนโตรฟูแรนโทอิน'), drug('fluconazole', 'ฟลูโคนาโซล'),
  drug('acyclovir', 'อะไซโคลเวียร์'), drug('oseltamivir', 'โอเซลทามิเวียร์'), drug('colistin', 'โคลิสติน'),
  drug('omeprazole', 'โอเมพราโซล'), drug('pantoprazole', 'แพนโทพราโซล'), drug('ranitidine', 'รานิทิดีน'),
  drug('domperidone', 'ดอมเพอริโดน'), drug('metoclopramide', 'เมโทโคลพราไมด์'), drug('ondansetron', 'ออนแดนซีตรอน', 'ออนดานเซตรอน'),
  drug('simethicone', 'ไซเมทิโคน'), drug('loperamide', 'โลเพอราไมด์'), drug('bisacodyl', 'ไบซาโคดิล'), drug('lactulose', 'แล็กทูโลส', 'แลคตูโลส'),
  drug('senna', 'เซนนา'), drug('hyoscine', 'ไฮออสซีน'), drug('metformin', 'เมทฟอร์มิน'), drug('glipizide', 'กลิพิไซด์'),
  drug('gliclazide', 'กลิคลาไซด์'), drug('pioglitazone', 'ไพโอกลิทาโซน'), drug('insulin', 'อินซูลิน'), drug('RI', 'อาร์ไอ'),
  drug('NPH', 'เอ็นพีเอช'), drug('amlodipine', 'แอมโลดิปีน', 'แอมโลดิปิน'), drug('enalapril', 'อีนาลาพริล'), drug('losartan', 'โลซาร์แทน'),
  drug('hydrochlorothiazide', 'ไฮโดรคลอโรไทอะไซด์'), drug('HCTZ', 'เอชซีทีแซด'), drug('furosemide', 'ฟูโรซีไมด์', 'ฟูโรเซไมด์'),
  drug('spironolactone', 'สไปโรโนแลกโตน', 'สไปโรโนแลคโตน'), drug('atenolol', 'อะทีโนลอล'), drug('metoprolol', 'เมโทโพรลอล'),
  drug('propranolol', 'โพรพราโนลอล'), drug('carvedilol', 'คาร์วีไดลอล'), drug('hydralazine', 'ไฮดราลาซีน'), drug('nifedipine', 'ไนเฟดิปีน'),
  drug('isosorbide dinitrate', 'ไอโซซอร์ไบด์ไดไนเตรต'), drug('ISDN', 'ไอเอสดีเอ็น'), drug('nitroglycerin', 'ไนโตรกลีเซอรีน'),
  drug('digoxin', 'ดิจอกซิน', 'ไดจ็อกซิน'), drug('amiodarone', 'อะมิโอดาโรน'), drug('adenosine', 'อะดีโนซีน'), drug('atropine', 'อะโทรปีน'),
  drug('adrenaline', 'อะดรีนาลีน'), drug('epinephrine', 'อีพิเนฟริน', 'เอพิเนฟริน'), drug('norepinephrine', 'นอร์อีพิเนฟริน', 'นอร์เอพิเนฟริน'),
  drug('dopamine', 'โดปามีน'), drug('dobutamine', 'โดบูทามีน'), drug('simvastatin', 'ซิมวาสแตติน', 'ซิมวาสตาติน'),
  drug('atorvastatin', 'อะทอร์วาสแตติน', 'อะทอร์วาสตาติน'), drug('gemfibrozil', 'เจมไฟโบรซิล'), drug('aspirin', 'แอสไพริน'),
  drug('clopidogrel', 'โคลพิโดเกรล'), drug('warfarin', 'วาร์ฟาริน'), drug('heparin', 'เฮพาริน', 'เฮปาริน'),
  drug('enoxaparin', 'อีน็อกซาพาริน', 'อีนอกซาพาริน'), drug('tranexamic acid', 'ทรานซามิค', 'ทรานเนซามิกแอซิด'),
  drug('vitamin K', 'วิตามินเค'), drug('salbutamol', 'ซัลบูทามอล'), drug('budesonide', 'บูเดโซไนด์'), drug('theophylline', 'ธีโอฟิลลีน'),
  drug('prednisolone', 'เพรดนิโซโลน'), drug('dexamethasone', 'เดกซาเมทาโซน', 'เด็กซาเมทาโซน'), drug('hydrocortisone', 'ไฮโดรคอร์ติโซน'),
  drug('methylprednisolone', 'เมทิลเพรดนิโซโลน'), drug('chlorpheniramine', 'คลอร์เฟนิรามีน'), drug('CPM', 'ซีพีเอ็ม'),
  drug('cetirizine', 'เซทิริซีน'), drug('loratadine', 'ลอราทาดีน'), drug('hydroxyzine', 'ไฮดรอกซีซีน'), drug('diazepam', 'ไดอะซีแพม'),
  drug('lorazepam', 'ลอราซีแพม'), drug('midazolam', 'มิดาโซแลม'), drug('haloperidol', 'ฮาโลเพอริดอล'), drug('quetiapine', 'เควไทอะปีน'),
  drug('amitriptyline', 'อะมิทริปไทลีน'), drug('fluoxetine', 'ฟลูออกซิทีน'), drug('sertraline', 'เซอร์ทราลีน'), drug('phenytoin', 'ฟีนิโทอิน'),
  drug('sodium valproate', 'โซเดียมวาลโปรเอต'), drug('levetiracetam', 'ลีเวไทราซีแทม'), drug('carbamazepine', 'คาร์บามาซีพีน'),
  drug('gabapentin', 'กาบาเพนติน'), drug('KCl', 'เคซีแอล'), drug('calcium gluconate', 'แคลเซียมกลูโคเนต'),
  drug('MgSO4', 'เอ็มจีเอสโอโฟร์'), drug('sodium bicarbonate', 'โซเดียมไบคาร์บอเนต'), drug('folic acid', 'โฟลิกแอซิด'),
  drug('ferrous sulfate', 'เฟอรัสซัลเฟต'), drug('allopurinol', 'อัลโลพูรินอล'), drug('colchicine', 'คอลชิซีน'),
  drug('levothyroxine', 'ลีโวไทร็อกซีน'), drug('PTU', 'พีทียู'), drug('naloxone', 'นาล็อกโซน'), drug('activated charcoal', 'แอคทิเวเต็ดชาร์โคล'),
  drug('mannitol', 'แมนนิทอล'), drug('albumin', 'อัลบูมิน'), drug('oxytocin', 'ออกซิโทซิน'), drug('nicardipine', 'นิคาร์ดิปีน'),
  drug('labetalol', 'ลาเบทาลอล'), drug('esomeprazole', 'เอสโอเมพราโซล'), drug('ketorolac', 'คีโตโรแลก'), drug('lidocaine', 'ลิโดเคน'),
  drug('propofol', 'โพรโพฟอล'), drug('ketamine', 'คีตามีน'), drug('succinylcholine', 'ซักซินิลโคลีน'), drug('rocuronium', 'โรคูโรเนียม'),
];

/** A carrier phrase around a term, to hear it inside speech as well as alone. */
export const CARRIER = ['ผู้ป่วย', 'ค่ะ'];

/**
 * Units and dose words. [written, spoken words]. These become the written unit only right after a number, in
 * src/shared/cleanup/medical.ts; they are said in the sentences below and spoken alone to see what the model writes.
 */
export const UNITS = [
  ['mg', 'มิลลิกรัม'], ['mL', 'มิลลิลิตร', 'ซีซี'], ['units', 'ยูนิต'], ['mcg', 'ไมโครกรัม'], ['mEq', 'มิลลิอิควิวาเลนต์', 'เอ็มอีคิว'],
  ['g', 'กรัม'], ['kg', 'กิโลกรัม'], ['mmHg', 'มิลลิเมตรปรอท'], ['L/min', 'ลิตรต่อนาที'], ['mL/hr', 'ซีซีต่อชั่วโมง', 'มิลลิลิตรต่อชั่วโมง'],
  ['°C', 'องศาเซลเซียส'], // องศา alone is also an angle: the pack makes it °C only after a temperature word
];

/**
 * Made-up example sentences: [what is said (Thai script, the synthesiser reads it), what the note should say].
 * `set`: 'mine' sentences may be used to find replacements; 'test' sentences are only ever measured, so the report's
 * held-out numbers are not tuned to them.
 */
export const SENTENCES = [
  // vital signs
  ['mine', 'บีพีหนึ่งร้อยยี่สิบทับแปดสิบ ชีพจรแปดสิบแปดครั้งต่อนาที', 'BP 120/80 PR 88/min'],
  ['mine', 'อุณหภูมิสามสิบแปดจุดห้าองศา หายใจยี่สิบครั้งต่อนาที', 'T 38.5 °C หายใจ 20 ครั้งต่อนาที'],
  ['mine', 'เอสพีโอทูเก้าสิบหกเปอร์เซ็นต์ ออนออกซิเจนแคนนูลาสามลิตรต่อนาที', 'SpO2 96% ออนออกซิเจน cannula 3 L/min'],
  ['test', 'วัดบีพีได้หนึ่งร้อยหกสิบทับเก้าสิบห้า', 'วัด BP ได้ 160/95'],
  ['test', 'ผู้ป่วยมีไข้ อุณหภูมิสามสิบเก้าจุดสององศาเซลเซียส', 'ผู้ป่วยมีไข้ T 39.2 °C'],
  ['test', 'ชีพจรหนึ่งร้อยสิบครั้งต่อนาที บีพีเก้าสิบทับหกสิบ', 'PR 110/min BP 90/60'],
  ['test', 'โอทูแซทเก้าสิบสองเปอร์เซ็นต์', 'O2 sat 92%'],
  ['mine', 'ดีทีเอ็กซ์สองร้อยห้าสิบ ให้อาร์ไอแปดยูนิต', 'DTX 250 ให้ RI 8 units'],
  ['test', 'ดีทีเอ็กซ์หกสิบ ให้ห้าสิบเปอร์เซ็นต์กลูโคสห้าสิบมิลลิลิตร', 'DTX 60 ให้ 50% กลูโคส 50 mL'],
  ['test', 'จีซีเอสสิบห้าคะแนน รูม่านตาสองมิลลิเมตรเท่ากัน', 'GCS 15 คะแนน รูม่านตา 2 มิลลิเมตรเท่ากัน'],
  // labs and imaging
  ['mine', 'ส่งซีบีซี บียูเอ็น ครีเอตินีน อีไลต์', 'ส่ง CBC BUN creatinine E\'lyte'],
  ['mine', 'ผลแอลเอฟทีปกติ เอชบีเอวันซีเจ็ดจุดสองเปอร์เซ็นต์', 'ผล LFT ปกติ HbA1c 7.2%'],
  ['test', 'เอฟบีเอสหนึ่งร้อยสามสิบ ส่งยูเอ', 'FBS 130 ส่ง U/A'],
  ['test', 'ทำอีเคจีและซีเอ็กซ์อาร์ก่อนแอดมิทไอซียู', 'ทำ EKG และ CXR ก่อน admit ICU'],
  ['mine', 'นัดทำซีทีสมองและเอ็มอาร์ไอพรุ่งนี้', 'นัดทำ CT สมองและ MRI พรุ่งนี้'],
  ['test', 'ผลซีบีซีดับเบิลยูบีซีหนึ่งหมื่นห้าพัน', 'ผล CBC WBC 15,000'],
  ['test', 'ส่งเอชซีสองขวด ยูซีหนึ่ง', 'ส่ง H/C 2 ขวด U/C 1'],
  ['mine', 'ผลพีทีไอเอ็นอาร์ปกติ', 'ผล PT INR ปกติ'],
  ['test', 'ส่งอีซีจีสิบสองลีด ส่งโทรโปนิน', 'ส่ง ECG 12 ลีด ส่ง troponin'],
  // diagnoses
  ['mine', 'ผู้ป่วยเป็นไฮเปอร์เทนชั่นและไดอะบีทีส', 'ผู้ป่วยเป็น hypertension และ diabetes'],
  ['mine', 'สงสัยนิวโมเนียร่วมกับเซปซิส', 'สงสัย pneumonia ร่วมกับ sepsis'],
  ['test', 'มีฟีเวอร์และดิสเนียมาสองวัน', 'มี fever และ dyspnea มา 2 วัน'],
  ['test', 'เซลลูไลติสที่ขาขวา', 'cellulitis ที่ขาขวา'],
  ['mine', 'แฟรกเจอร์กระดูกข้อมือซ้าย', 'fracture กระดูกข้อมือซ้าย'],
  ['test', 'สงสัยแอพเพนดิไซติส ปรึกษาศัลยแพทย์', 'สงสัย appendicitis ปรึกษาศัลยแพทย์'],
  ['test', 'ประวัติซีเอชเอฟ ซีโอพีดี และซีเคดี', 'ประวัติ CHF COPD และ CKD'],
  ['mine', 'ผู้ป่วยสโตรกมาด้วยแขนขาอ่อนแรง', 'ผู้ป่วย stroke มาด้วยแขนขาอ่อนแรง'],
  ['test', 'สงสัยเอ็มไอ ส่งต่อซีซียู', 'สงสัย MI ส่งต่อ CCU'],
  ['test', 'มีประวัติเอชทีดีเอ็มดีแอลพี', 'มีประวัติ HT DM DLP'],
  ['mine', 'ผู้ป่วยไฮโปไกลซีเมีย ให้กลูโคสทางหลอดเลือดดำ', 'ผู้ป่วย hypoglycemia ให้กลูโคสทางหลอดเลือดดำ'],
  ['test', 'ภาวะไฮโปคาลีเมีย ให้เคซีแอลทางปาก', 'ภาวะ hypokalemia ให้ KCl ทางปาก'],
  ['test', 'สงสัยเดงกี ส่งเอ็นเอสวัน', 'สงสัย dengue ส่ง NS1'],
  ['mine', 'เป็นยูทีไอ ให้เซฟไตรอะโซน', 'เป็น UTI ให้ ceftriaxone'],
  // drugs and doses
  ['mine', 'พาราเซตามอลห้าร้อยมิลลิกรัม ครั้งละสองเม็ด ทุกหกชั่วโมง', 'paracetamol 500 mg ครั้งละ 2 เม็ด ทุก 6 ชั่วโมง'],
  ['mine', 'อะม็อกซีซิลลินห้าร้อยมิลลิกรัม วันละสามครั้ง หลังอาหาร', 'amoxicillin 500 mg วันละ 3 ครั้ง หลังอาหาร'],
  ['test', 'เซฟไตรอะโซนสองกรัม ไอวี วันละครั้ง', 'ceftriaxone 2 g IV วันละครั้ง'],
  ['test', 'โอเมพราโซลยี่สิบมิลลิกรัม ก่อนอาหารเช้า', 'omeprazole 20 mg ก่อนอาหารเช้า'],
  ['mine', 'เมทฟอร์มินห้าร้อยมิลลิกรัม ครั้งละหนึ่งเม็ด วันละสองครั้ง', 'metformin 500 mg ครั้งละ 1 เม็ด วันละ 2 ครั้ง'],
  ['test', 'แอมโลดิปีนห้ามิลลิกรัม วันละหนึ่งครั้ง', 'amlodipine 5 mg วันละ 1 ครั้ง'],
  ['test', 'โลซาร์แทนห้าสิบมิลลิกรัม พีโอ โอดี', 'losartan 50 mg PO OD'],
  ['mine', 'ซิมวาสแตตินยี่สิบมิลลิกรัม ก่อนนอน', 'simvastatin 20 mg ก่อนนอน'],
  ['test', 'อีน็อกซาพารินหกสิบมิลลิกรัม เอสซี ทุกสิบสองชั่วโมง', 'enoxaparin 60 mg SC ทุก 12 ชั่วโมง'],
  ['mine', 'อินซูลินอาร์ไอสิบยูนิต เอสซี', 'insulin RI 10 units SC'],
  ['test', 'มอร์ฟีนสามมิลลิกรัม ไอวี พีอาร์เอ็น', 'morphine 3 mg IV PRN'],
  ['test', 'ออนแดนซีตรอนสี่มิลลิกรัม ไอวี', 'ondansetron 4 mg IV'],
  ['mine', 'ฟูโรซีไมด์สี่สิบมิลลิกรัม ไอวี สแตท', 'furosemide 40 mg IV STAT'],
  ['test', 'ให้เอ็นเอสเอสหนึ่งพันมิลลิลิตร ไอวี หนึ่งร้อยซีซีต่อชั่วโมง', 'ให้ NSS 1000 mL IV 100 mL/hr'],
  ['mine', 'ไดโคลฟีแนคยี่สิบห้ามิลลิกรัม ทีไอดี หลังอาหาร', 'diclofenac 25 mg TID หลังอาหาร'],
  ['test', 'ทรามาดอลห้าสิบมิลลิกรัม บีไอดี', 'tramadol 50 mg BID'],
  ['test', 'แอสไพรินแปดสิบเอ็ดมิลลิกรัม และโคลพิโดเกรลเจ็ดสิบห้ามิลลิกรัม', 'aspirin 81 mg และ clopidogrel 75 mg'],
  ['mine', 'ซัลบูทามอลพ่นทุกสี่ชั่วโมง', 'salbutamol พ่นทุก 4 ชั่วโมง'],
  ['test', 'เดกซาเมทาโซนสี่มิลลิกรัม ไอวี ทุกหกชั่วโมง', 'dexamethasone 4 mg IV ทุก 6 ชั่วโมง'],
  ['test', 'เมโทรนิดาโซลห้าร้อยมิลลิกรัม ไอวี ทุกแปดชั่วโมง', 'metronidazole 500 mg IV ทุก 8 ชั่วโมง'],
  ['test', 'เฮพารินห้าพันยูนิต เอสซี', 'heparin 5000 units SC'],
  // orders and nursing notes
  ['mine', 'เอ็นพีโอหลังเที่ยงคืน', 'NPO หลังเที่ยงคืน'],
  ['test', 'บันทึกไอโอทุกแปดชั่วโมง', 'บันทึก I/O ทุก 8 ชั่วโมง'],
  ['test', 'ย้ายผู้ป่วยจากอีอาร์ไปไอพีดี', 'ย้ายผู้ป่วยจาก ER ไป IPD'],
  ['mine', 'นัดติดตามที่โอพีดีอีกสองสัปดาห์', 'นัดติดตามที่ OPD อีก 2 สัปดาห์'],
  ['test', 'ใส่เอ็นจีทูปและโฟลีย์แคทเทเตอร์', 'ใส่ NG tube และโฟลีย์ catheter'],
  ['test', 'ทำแผลเดรสซิ่งวันละสองครั้ง', 'ทำแผล dressing วันละ 2 ครั้ง'],
  ['test', 'ผู้ป่วยดีเอ็นอาร์ ไม่ทำซีพีอาร์', 'ผู้ป่วย DNR ไม่ทำ CPR'],
  ['mine', 'รีเฟอร์ไปโรงพยาบาลศูนย์', 'refer ไปโรงพยาบาลศูนย์'],
  ['test', 'คอนซัลต์อายุรกรรม', 'consult อายุรกรรม'],
  // everyday Thai that must stay as it is (the pack must not touch these)
  ['test', 'ผู้ป่วยนอนหลับได้ดี ไม่มีอาการปวด', 'ผู้ป่วยนอนหลับได้ดี ไม่มีอาการปวด'],
  ['test', 'ญาติมาเยี่ยมตอนบ่าย', 'ญาติมาเยี่ยมตอนบ่าย'],
  ['test', 'ห้ามรับประทานอาหารรสจัด', 'ห้ามรับประทานอาหารรสจัด'],
  ['test', 'ทานข้าวได้ครึ่งจาน ดื่มน้ำได้มาก', 'ทานข้าวได้ครึ่งจาน ดื่มน้ำได้มาก'],
];

/**
 * Lowercase spellings that are also English words but are kept as replacements anyway, because the model writes the
 * abbreviation in lowercase and a note needs it. Listed as risky in the report: "bun" in English text becomes "BUN".
 */
export const ENGLISH_OK = ['bun', 'bid', 'tid', 'po', 'od', 'ast', 'alt', 'alp', 'echo', 'mi', 'gi'];
// Not kept, so the model's lowercase stays: er, or, ed, map, pi, cad, uri, ra, age, ca, ich, sah, pad (English words
// people write in notes too). Their Thai spellings (อีอาร์ → ER, โออาร์ → OR) are still replaced.

/**
 * Made-up everyday text with words close to the pack's spellings. The pack must not change any of it; evaluate.mjs
 * reports any that it does, and test/medical.test.ts checks the same kind of text.
 */
/**
 * Words of the everyday word list (everyday-th.txt) that the pack may still change: spellings of a term, which the
 * corpus and the dictionary hold because they have medical words, and medical words made with a term (ซีทีสแกน).
 * Every other word of that list that the pack would change, by its exact list or by near matching, is never changed
 * (candidates.md lists them: แอดมิน, ค่อนวัน, เสพติด, ไดออกซิน, เอสซีแอสเสท, บีทีเอส, ไอโอดิน…).
 */
export const NEAR_OK = [
  'เพร็ดนิโซโลน', 'อะดรีนาลิน', 'อดรีนาลิน', 'สโตร๊ค', 'ครีอะตินีน', 'ซาลบูทานอล', 'ซิโปรฟลอกซาซิน', 'เซฟทริอะโซน',
  'ทิโอฟิลีน', 'ไนเฟดิพีน', 'บิซาโคดิล', 'บิสาโคดิล', 'เพนนิซซิลลิน', 'เพนนิซิลิน', 'เพนิซิลิน', 'เพนิซิลลินจี',
  'ฟิไนโตอิน', 'เมโทรไนดาโซล', 'เมลิออยโดซีส', 'เล็ปโตสไปโรซิส', 'เลปโตสไปโรซีส', 'แล็กตูโลส', 'อ็อกซิโทซิน',
  'อะโทรพีน', 'อะบูมิน', 'แอลบูมิน', 'อะม็อกซี่ซิลีน', 'อัลเลอจี', 'อินสุลิน', 'อิพิเนฟริน', 'โอเซลตามิเวียร์',
  'โอมีพราโซล', 'ไอบูโปรเฟน', 'ไฮโดรคอรติโซน', 'ซีทีสแกน', 'โมบายไอซียู',
];

export const GUARD = [
  'ทาไอโอดีนที่แผลวันละครั้ง', 'ใส่เพลทดามกระดูกไว้', 'เปิดแอร์ให้เย็นหน่อย', 'ซื้อคอมพิวเตอร์ใหม่', 'ตกใจจนช็อก',
  'ไปตัดทรงผมมา', 'กินฟาสต์ฟู้ดบ่อย', 'ใส่แมสทุกครั้งที่ออกจากบ้าน', 'อุณหภูมิห้องวันนี้ร้อนมาก', 'งอเข่าได้เก้าสิบองศา',
  'ห้ามเข้าห้องนี้', 'เก้าอี้ตัวนี้หัก', 'มีพี่น้องสามคน', 'ความดันในการทำงานสูง', 'ชีพจรของเมืองนี้คือตลาด',
  'ส่งของให้ลูกค้า', 'ทีละคน', 'เขาเป็นคนดีมาก', 'ซีรีส์เรื่องนี้สนุก', 'บีบมือแน่นๆ', 'อีกสักพักค่อยไป',
  'ลมพัดแรงมาก', 'ซีอิ๊วขาวขวดใหญ่', 'ไอแห้งๆ ตลอดคืน', 'จองตั๋วเครื่องบินแล้ว', 'แม่ทำแกงเขียวหวาน',
  'เดินออกกำลังกายตอนเย็น', 'โอเคครับ', 'เอาไว้ก่อน', 'please send the report by Friday', 'we need more time',
  'the patient is stable', 'mom is at home', 'open the map', 'the cat sat on the pad', 'it is an old age problem',
  'พักผ่อนให้เพียงพอ', 'ดื่มน้ำอุ่น', 'ไปเที่ยวทะเลมา', 'ทำงานล่วงเวลา',
  // everyday words that sound close to a drug or clinical word, for near matching (0.4)
  'กินวิตามินซีทุกวัน', 'ยาเสพติดเป็นภัยต่อสังคม', 'ซื้อหมูสามชั้นมาทำกับข้าว', 'ศาลชั้นต้นตัดสินแล้ว',
  'เปิดคอนโซลเล่นเกม', 'ช่วงนี้เธอดูซูบซีดลง', 'บินไปลาตินอเมริกา', 'ใช้แสงเลเซอร์ตัด', 'ซูเปอร์มาร์เก็ตใกล้บ้าน',
  'ขี่มอเตอร์ไซค์ไปทำงาน', 'ไปดูเพนกวินที่สวนสัตว์', 'ลูกชอบไดโนเสาร์', 'เซฟไฟล์ไว้ก่อน', 'สระว่ายน้ำใส่คลอรีน',
  'หม้ออะลูมิเนียมใบใหญ่', 'ด้วยเมตตากรุณา', 'บินไปลอสแองเจลิส', 'สมัครสินเชื่อบ้าน', 'เครื่องนี้มีเซนเซอร์',
  'ไปเดินพารากอน', 'ฟังเพลงแจซ', 'เพาเวอร์แบงก์แบตหมด', 'ดูซีรีส์ฝรั่งเศส', 'แม่ซื้อแอปเปิ้ลมา',
  'ผู้ป่วยเสพติดสุรามานาน', 'นั่งอยู่ในห้องคอนโซล', 'ปัจจัยเสี่ยงคือแฟกเตอร์นี้',
];

/**
 * Spellings the model wrote that the checks in mine.mjs let through but a person reading the list did not: everyday
 * words, or words that would only be safe in a note. build.mjs never makes them replacements.
 */
export const NEVER = [
  'ที่ดี', 'มีสิ่ง', 'มีสิง', 'มีภาพ', 'ดีภาพ', 'ใบแพ้', 'ใบแพบ', 'พาร์ท', 'ตัวเอ', 'ตัวซา', 'แล้วลง', 'แล้วนบ', 'มีคู่', 'พีคู่',
  'พี่ที', 'พี่ที่ที', 'สี่สี่', 'ซีชื่อ', 'ซีชือ', 'นีที่', 'โต้ดี', 'เคมีโอ', 'สคาร์ด', 'สคารด', 'นิคอยู่', 'นิกอยู่', 'ไอเลีย',
  'ฮีมอร่อย', 'ยูรี่', 'เอรี่', 'ซีวอร', 'เสิรด', 'มีโทคลู่ปรามย', 'no นo', 'it คiอ', 'uh ixs', 'ครานสามี', 'aras', 'vs', 'dc',
];
