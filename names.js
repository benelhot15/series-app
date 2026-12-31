// Hebrew names of well-known series and the name TVmaze lists them under.
// Works with no translation service. One line each: Hebrew spellings | English.
export const NAMES = `
הארי פוטר|Harry Potter
משחקי הכס|Game of Thrones
בית הדרקון|House of the Dragon
אביר שבע הממלכות,אביר משבע הממלכות|A Knight of the Seven Kingdoms
שובר שורות,ברייקינג באד|Breaking Bad
סמוך על סול,בטר קול סול|Better Call Saul
פלוריבוס|Pluribus
חברים|Friends
איך פגשתי את אמא|How I Met Your Mother
המפץ הגדול|The Big Bang Theory
שלדון הצעיר|Young Sheldon
סיינפלד|Seinfeld
המשרד|The Office
משפחה מודרנית|Modern Family
מחלקת גנים ונוף|Parks and Recreation
ברוקלין תשע תשע,ברוקלין 99|Brooklyn Nine-Nine
אבוט אלמנטרי|Abbott Elementary
טד לאסו|Ted Lasso
שני גברים וחצי|Two and a Half Men
משפחת סימפסון,הסימפסונים|The Simpsons
איש משפחה|Family Guy
סאות פארק,סאות' פארק|South Park
ריק ומורטי|Rick and Morty
דברים מוזרים,סטריינגר ת'ינגס,סטריינג'ר ת'ינגס|Stranger Things
בית הנייר|La Casa de Papel
ברלין|Berlin
משחק הדיונון,משחקי הדיונון|Squid Game
הכתר|The Crown
ברידג'רטון,ברידגרטון|Bridgerton
וונסדיי|Wednesday
המכשף|The Witcher
אפל,דארק|Dark
אוזרק|Ozark
נרקוס|Narcos
בית הקלפים|House of Cards
מראה שחורה|Black Mirror
אמילי בפריז|Emily in Paris
את|You
גמביט המלכה|The Queen's Gambit
התבגרות|Adolescence
האחרונים מבינינו,האחרון מבינינו|The Last of Us
היורשים,יורשים|Succession
הלוטוס הלבן|The White Lotus
אופוריה|Euphoria
הסופרנוס|The Sopranos
הסמויה|The Wire
צ'רנוביל,צרנוביל|Chernobyl
בלש אמיתי|True Detective
ווסטוורלד|Westworld
סקס והעיר הגדולה|Sex and the City
וככה זה|And Just Like That...
הפינגווין|The Penguin
הפיט|The Pitt
ניתוק|Severance
סוסים איטיים|Slow Horses
תוכנית הבוקר|The Morning Show
המוסד|Foundation
סיילו|Silo
האולפן|The Studio
שרינקינג|Shrinking
הדוב|The Bear
שוגון|Shōgun
פארגו|Fargo
האנטומיה של גריי|Grey's Anatomy
האוס|House
אי אר|ER
הרופא הטוב,רופא טוב|The Good Doctor
סקראבס|Scrubs
אבודים|Lost
נמלט,נמלטים|Prison Break
דקסטר|Dexter
הומלנד|Homeland
המתים המהלכים|The Walking Dead
פיקי בליינדרס|Peaky Blinders
שרלוק|Sherlock
דוקטור הו|Doctor Who
אחוזת דאונטון|Downton Abbey
חליפות|Suits
האישה הטובה|The Good Wife
מד מן|Mad Men
האמריקאים|The Americans
סיפורה של שפחה|The Handmaid's Tale
שקרים קטנים גדולים|Big Little Lies
ילוסטון|Yellowstone
לנדמן|Landman
טולסה קינג|Tulsa King
ריצ'ר|Reacher
הבנים|The Boys
פולאאוט|Fallout
שר הטבעות,טבעות הכוח|The Lord of the Rings: The Rings of Power
המנדלוריאן|The Mandalorian
אנדור|Andor
לוקי|Loki
וונדה ויז'ן,וונדהויז'ן|WandaVision
דרדוויל|Marvel's Daredevil
הפלאש|The Flash
החץ|Arrow
יומני הערפד|The Vampire Diaries
על טבעי|Supernatural
באפי ציידת הערפדים|Buffy the Vampire Slayer
בנות גילמור|Gilmore Girls
עקרות בית נואשות|Desperate Housewives
אחת שיודעת|Gossip Girl
ריברדייל|Riverdale
זה אנחנו|This Is Us
קוברה קאי|Cobra Kai
לוציפר|Lucifer
הרשימה השחורה|The Blacklist
להרוג את איב|Killing Eve
פליבאג|Fleabag
וואן פיס|One Piece
התקפת הטיטאנים|Attack on Titan
מחברת המוות|Death Note
נארוטו|Naruto
פאודה|Fauda
שטיסל|Shtisel
טהרן|Tehran
בטיפול|BeTipul
חטופים|Hatufim
הבורר|Ha-Borer
אוף דה רקורד|Off the Record
`.trim().split('\n').flatMap(l => { const [he, en] = l.split('|'); return he.split(',').map(h => [h, en]); });
