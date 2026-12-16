// TEST CONTENT for development. Not real opinions or results: every item is
// saved with the test mark, carries a "Test" label on the site, and can be
// hidden, reset or deleted in Admin > Poll Manager > Test content.
//
// Each group tests one format, and within a group every item differs in
// length, number of answers or what appears after voting. Simulated counts (s)
// are made up; the site keeps them apart from real votes and labels them.
//
// Poll:  k slug, c category, q question, o answers, f format, l layout,
//        img / vid / say media, b blocks under the question, r blocks after
//        voting, s simulated votes, plus change / closed / closesIn / sponsor.
// Facts in explanations are public knowledge; their sources are linked.

const M = '/test-media/';
const ctx = (text) => ({ type: 'context', text });
const more = (title, text) => ({ type: 'read_more', title, text });
const pic = (name, alt, caption = '') => ({ type: 'image', url: `${M}${name}.jpg`, alt, caption });
const src = (...items) => ({ type: 'sources', items: items.map(([label, url]) => ({ label, url })) });
const why = (title, text) => ({ type: 'explanation', title, text });
const matters = (text) => ({ type: 'why_matters', text });
const views = (...items) => ({ type: 'perspectives', items: items.map(([label, text]) => ({ label, text })) });
const facts = (...items) => ({ type: 'related', title: 'Good to know', items: items.map(([label, text]) => ({ label, text })) });
const people = { type: 'community' };
const ai = { type: 'ai_insight' };

const video = [
  { k: 'stadium-seats', c: 'sports', vid: 'cricket', q: 'Should stadiums keep a block of ₹100 seats for every match?', f: 'yes_no', o: ['Yes', 'No'],
    r: [views(['A student fan', 'A low price is the only way I will ever watch a match from the stands.'], ['A ground manager', 'Cheap seats are possible, but someone has to pay for cleaning and security.']), people], s: [1840, 310] },
  { k: 'monsoon-commute', c: 'trending', vid: 'rain', q: 'What slows your city down most when it rains?', o: ['Flooded roads', 'Trains running late', 'No autos or cabs', 'Power cuts'],
    b: [ctx('Think about your own last rainy week, not the whole country.')],
    r: [why('Why one hour of rain can stop a city', 'City drains are built for an expected amount of rain per hour. When hard surfaces replace open ground, more water reaches the drains at once, and blocked drains carry even less. That is why a short, heavy burst often causes more trouble than a full day of light rain.'), people, ai], s: [920, 410, 530, 260] },
  { k: 'window-seat', c: 'trending', vid: 'train', q: 'Window seat or aisle seat on a long train journey?', o: ['Window', 'Aisle'], change: true },
  { k: 'diwali-plan', c: 'relationships', vid: 'diwali', q: 'What makes Diwali feel like Diwali to you?', o: ['Family at home', 'Lights and rangoli', 'Sweets', 'Meeting old friends'],
    r: [people, matters('Families live further apart than they used to. What people miss most says a lot about how festivals are changing.')], s: [700, 420, 380, 290] },
  { k: 'chai-time', c: 'food', vid: 'chai', q: 'How many cups of chai is too many in a day?', o: ['More than 2', 'More than 4', 'There is no such number'],
    r: [facts(['Tea and caffeine', 'A cup of tea usually has less caffeine than a cup of filter coffee.'], ['Cutting chai', 'Half a glass, made to be shared or finished quickly.']), people] },
];

const videoAudio = [
  { k: 'fast-trains', c: 'tech', vid: 'train', q: 'Should new railway money go to faster trains or more ordinary ones?', o: ['Faster trains', 'More ordinary trains', 'Half and half'],
    say: ['A faster train saves hours for some people.', 'An extra ordinary train gives a seat to many more.', 'If you had to choose, where should the money go?'],
    r: [views(['A weekly traveller', 'Two hours saved every week is a full day each month.'], ['A seasonal worker', 'I do not need speed. I need a confirmed seat.']), people, ai], s: [610, 1130, 890] },
  { k: 'quiet-crackers', c: 'trending', vid: 'diwali', q: 'Should noisy crackers have a fixed time limit?', f: 'yes_no', o: ['Yes', 'No'],
    say: ['For some homes, crackers are the best part of the night.', 'For others, with babies, pets or older people, it is the hardest part.', 'Should there be a fixed time for noise?'], r: [people] },
  { k: 'rain-day-off', c: 'career', vid: 'rain', q: 'Heavy rain alert: should offices switch to work from home by default?', o: ['Yes, always', 'Only on red alerts', 'Let people choose', 'No'],
    say: ['The alert comes at six in the morning.', 'Some people are already on the road by seven.', 'Should the office decide for everyone?'],
    r: [matters('A clear rule, announced early, matters most to people who travel far or have no choice of transport.'), people], s: [480, 900, 620, 110] },
  { k: 'night-matches', c: 'sports', vid: 'cricket', q: 'Day matches or night matches?', o: ['Day', 'Night', 'Day-night'],
    say: ['Day matches bring families.', 'Night matches bring noise and lights.', 'Which one do you plan your day around?'] },
  { k: 'car-free-sunday', c: 'trending', vid: 'traffic', q: 'Would you support one car-free Sunday a month on your main road?', o: ['Yes', 'Only in the morning', 'No, it would cause trouble'],
    say: ['Imagine your main road with no cars for one Sunday.', 'Children cycling, stalls on the road, quieter air.', 'And the buses going another way.', 'Would you support it?'],
    r: [pic('market-wide', 'Illustration of a street market stall', 'Illustration: a street used as a market'), views(['A shop owner', 'More people walking could mean more sales, or none if my customers come by car.'], ['A parent', 'My children have nowhere else to cycle.'], ['A driver', 'I work on Sundays. The detour costs me money.']), people] },
];

const imageAudio = [
  { k: 'local-market', c: 'food', img: 'market', q: 'Where do you get the best vegetables?', o: ['Street market', 'Supermarket', 'Delivery app'],
    say: ['You can touch and choose at the market.', 'The app comes to your door in minutes.', 'Where do your vegetables come from?'], r: [people], s: [1250, 430, 760] },
  { k: 'single-screens', c: 'entertainment', img: 'cinema', q: 'Should old single-screen cinemas be saved?', f: 'yes_no', o: ['Yes', 'No'],
    say: ['One screen, a thousand seats, and whistles at the hero’s entry.', 'Many of these halls are closing.', 'Are they worth saving?'],
    r: [views(['A film lover', 'A full single screen is the closest thing films have to a stadium.'], ['A hall owner', 'The building costs more to run than it earns on most weekdays.']), people] },
  { k: 'exam-or-project', c: 'career', img: 'books', q: 'Which shows what a student really knows?', o: ['Final exam', 'Project work', 'Regular small tests', 'Talking to the student'],
    say: ['Three hours and one paper can decide a year.', 'A project shows months of work, but not always whose work.', 'What would you trust?'], r: [people, ai], s: [350, 820, 640, 470] },
  { k: 'first-trip', c: 'relationships', img: 'beach', q: 'First trip with friends: planned or unplanned?', o: ['Every hour planned', 'Just book and go'], say: ['One friend has a spreadsheet.', 'The other has a backpack and no tickets.', 'Who are you travelling with?'] },
  { k: 'cash-or-upi', c: 'tech', img: 'phone', q: 'Could you go a full week without cash?', o: ['Easily', 'With some trouble', 'Not where I live'],
    say: ['Vegetables, auto, temple, barber, tea.', 'One week, no cash at all.', 'Could you do it?'],
    r: [why('Why it depends on where you live', 'Digital payment needs three things at the same moment: a phone, a signal and a shopkeeper who accepts it. In big cities all three are common. If one is missing, cash is still the only thing that works.'), src(['National Payments Corporation of India', 'https://www.npci.org.in/']), people], s: [1400, 620, 180] },
];

const voice = [
  { k: 'voice-notes', c: 'relationships', q: 'A three-minute voice note arrives. What do you do?', o: ['Listen at once', 'Play it at double speed', 'Reply “text me”', 'Pretend I never saw it'],
    say: ['Your phone lights up.', 'It is a voice note. It is three minutes long.', 'And it starts with: so, listen.', 'What do you do?'], r: [people], s: [300, 880, 260, 410] },
  { k: 'mother-tongue', c: 'trending', q: 'Should the first years of school be in the mother tongue?', f: 'yes_no', o: ['Yes', 'No'],
    say: ['A child starts school at six.', 'At home the family speaks one language. At school the books are in another.', 'Should the first years be in the language the child already knows?'],
    r: [views(['A primary teacher', 'Children learn to read faster in a language they already speak.'], ['A parent who moved cities', 'Our mother tongue is not the local language here. Which one would the school pick?']), src(['National Education Policy 2020, Ministry of Education', 'https://www.education.gov.in/']), people] },
  { k: 'remake-songs', c: 'entertainment', q: 'Remixes of old songs: enjoy them or stop them?', o: ['Enjoy them', 'Only with the original singer’s blessing', 'Leave the classics alone'], say: ['The tune is forty years old.', 'The beat is from last week.', 'Are you dancing, or leaving?'] },
  { k: 'screen-limit', c: 'gaming', q: 'Who should set a teenager’s gaming hours?', o: ['Parents', 'The teenager', 'The game itself', 'Both, together'],
    say: ['It is one in the morning. One last match.', 'It was also one last match at midnight.', 'Who should decide when to stop?'], r: [matters('The answer changes who is responsible: the family, the player or the company that makes the game.'), people, ai], s: [390, 180, 220, 1010] },
  { k: 'street-names', c: 'trending', q: 'Directions: do you trust the map or ask a person?', o: ['Map', 'A person at the tea stall'], say: ['The map says turn left.', 'The man at the tea stall says: not that road, it is closed.', 'Who do you believe?'] },
];

const background = [
  { k: 'hill-weekend', c: 'trending', img: 'mountains', l: 'full', q: 'Would you give up your phone for a free week in the hills?', f: 'yes_no', o: ['Yes', 'No'], s: [770, 640] },
  { k: 'moon-next', c: 'tech', img: 'moon', l: 'full', q: 'What should India’s next big space goal be?', o: ['People in orbit', 'Bring back Moon rock', 'A space station', 'More weather satellites'],
    r: [why('Where things stand', 'On 23 August 2023, Chandrayaan-3 made India the fourth country to land softly on the Moon, and the first to do it near the Moon’s south pole. Each option here needs very different technology, money and time.'), src(['Chandrayaan-3, ISRO', 'https://www.isro.gov.in/']), people], s: [980, 540, 610, 450] },
  { k: 'beach-clean', c: 'trending', img: 'beach', l: 'full', q: 'Who should keep tourist beaches clean?', o: ['Visitors', 'Local government', 'Hotels and shops nearby'], b: [ctx('Choose the one that should carry the main responsibility.')], r: [people] },
  { k: 'front-row', c: 'entertainment', img: 'cinema', l: 'full', q: 'Phone out in the cinema hall: how strict should it be?', o: ['Ask them to leave', 'One warning', 'Let people be'], r: [people], s: [430, 1120, 150] },
  { k: 'chess-school', c: 'gaming', img: 'chess', l: 'full', q: 'Should chess be a regular school subject?', o: ['Yes, for everyone', 'As an option', 'No, keep it a hobby'],
    r: [facts(['Youngest champion', 'In December 2024, D. Gukesh became the youngest undisputed world chess champion, at 18.'], ['First Indian grandmaster', 'Viswanathan Anand earned the title in 1988.']), src(['International Chess Federation', 'https://www.fide.com/']), people] },
];

const photo = [
  { k: 'thali-or-course', c: 'food', img: 'thali', q: 'Everything on one thali, or one dish at a time?', o: ['Thali', 'One at a time'] },
  { k: 'four-day-week', c: 'career', img: 'office', q: 'Same salary, same total hours: five shorter days or four longer ones?', o: ['Five shorter days', 'Four longer days'],
    b: [ctx('Both choices add up to the same number of hours in a week.')], r: [views(['A parent of two', 'Shorter days mean I see my children before bed.'], ['A person who commutes 3 hours', 'One less trip a week gives me my life back.']), people], s: [560, 1240] },
  { k: 'stadium-food', c: 'sports', img: 'cricket', q: 'What ruins a day at the stadium?', o: ['Food prices', 'Long queues', 'Parking', 'A seat behind a pillar'], r: [people], s: [690, 720, 380, 900] },
  { k: 'degree-or-skill', c: 'career', img: 'books', q: 'Hiring for your own shop: degree or experience?', o: ['Degree', 'Two years of experience', 'A one-week trial'], r: [matters('Most first jobs ask for experience that a first job is supposed to give.'), people, ai] },
  { k: 'qr-everywhere', c: 'tech', img: 'phone', q: 'Restaurant menu: QR code or paper?', o: ['QR code', 'Paper', 'Just tell me what is good'], change: true, r: [people], s: [240, 830, 990] },
];

const inside = [
  { k: 'first-train', c: 'trending', l: 'poster', q: 'Guess: when did India’s first passenger train run?', o: ['1833', '1853', '1873', '1893'], b: [pic('train-wide', 'Illustration of a train passing hills', 'Illustration, not the original train')],
    r: [why('The answer: 1853', 'On 16 April 1853 a train carried about 400 passengers from Bori Bunder in Bombay to Thane, a distance of about 34 km. The result above shows what people guessed, not what is correct.'), src(['Indian Railways', 'https://indianrailways.gov.in/'])], s: [210, 780, 340, 120] },
  { k: 'signal-timer', c: 'trending', l: 'poster', q: 'At a long red light, do you switch off the engine?', o: ['Always', 'If the timer is long', 'Never'], b: [pic('traffic-wide', 'Illustration of cars on a wide city road')], r: [people] },
  { k: 'home-or-hotel', c: 'food', l: 'poster', q: 'Which of these would you order first?', o: ['Samosa', 'Dosa', 'Momo'],
    b: [{ type: 'gallery', images: [['samosa', 'Illustration of samosas'], ['dosa', 'Illustration of a dosa with chutney'], ['momo', 'Illustration of momos']].map(([n, alt]) => ({ url: `${M}${n}-square.jpg`, alt })) }], s: [640, 910, 450] },
  { k: 'lander-photo', c: 'tech', l: 'poster', q: 'Space missions: worth the money while people still need homes?', f: 'yes_no', o: ['Yes', 'No'], b: [pic('moon-wide', 'Illustration of a lander on the Moon', 'Illustration')],
    r: [pic('moon-wide', 'Illustration of a lander on the Moon', 'Pictures can appear on this side too'), views(['An engineer', 'Weather warnings and maps came from space work, and they save lives on the ground.'], ['A social worker', 'A roof is not something a family can wait twenty years for.']), people, ai], s: [1020, 690] },
  { k: 'board-game', c: 'gaming', l: 'poster', q: 'Power cut at home. Which game comes out?', o: ['Chess', 'Cards', 'Ludo', 'Antakshari'], b: [pic('chess-wide', 'Illustration of two chess kings')], r: [people] },
];

const longText = 'Plastic bags are light, cheap and waterproof, which is why they spread so quickly. The same qualities make them hard to deal with later: they blow away, block drains and break into small pieces that stay in soil and water.\n\nOn 1 July 2022, India banned a list of single-use plastic items with low use and high littering potential, such as plastic straws, cutlery, and sticks on earbuds and balloons. Bags are handled by a separate rule on thickness: since 31 December 2022 carry bags must be at least 120 microns thick, so that they are strong enough to use again.\n\nShops say thicker bags cost more. Customers say cloth bags are easy to forget. Both are true, and both depend on habit more than on law.\n\nThis question asks only about a price. It does not ask whether bags should be banned.';
const readMore = [
  { k: 'bag-price', c: 'trending', q: 'Should every carry bag cost at least ₹10?', f: 'yes_no', o: ['Yes', 'No'], b: [more('The background', longText), src(['Ministry of Environment, Forest and Climate Change', 'https://moef.gov.in/'])], r: [people, ai], s: [860, 790] },
  { k: 'right-to-disconnect', c: 'career', q: 'Work messages after 8 pm: what should the rule be?', o: ['No messages at all', 'Only real emergencies', 'Send, but no reply expected', 'No rule needed'],
    b: [ctx('Some countries already give workers a legal right not to reply.'), more('What such a rule can look like', 'France gave employees in larger companies a “right to disconnect” in 2017. It does not ban messages. It asks companies and staff to agree on hours when nobody has to answer.\n\nA rule can be written by law, by a company, or by a team. Each one protects different people.')],
    r: [why('What the choices trade off', 'A full ban is the easiest to understand and the hardest to live with in hospitals, deliveries or support work. “No reply expected” changes little if a manager still notices who replied. That is why many teams start with emergencies only, and write down what counts as one.'), people], s: [420, 1180, 530, 160] },
  { k: 'monsoon-facts', c: 'trending', q: 'Do you plan your year around the monsoon?', o: ['Yes, completely', 'A little', 'Not at all'], b: [more('Why the monsoon matters', 'Most of India gets about three quarters of its yearly rain between June and September. Farming, power and drinking water all depend on those four months.')] },
  { k: 'loot-boxes', c: 'gaming', q: 'Should games be allowed to sell mystery boxes to under-18s?', f: 'yes_no', o: ['Yes', 'No'], b: [more('What is a mystery box?', 'You pay first and find out what you got afterwards. It may be something rare or something you already have. Some countries treat it like gambling, others do not.')],
    r: [views(['A player', 'I know the odds. It is my pocket money.'], ['A parent', 'A child does not see the odds. They see the animation.']), people] },
  { k: 'metro-fares', c: 'tech', q: 'Should metro rides cost less outside rush hour?', o: ['Yes', 'No, keep one price', 'Make them free for students'],
    b: [ctx('Trains run half empty in the afternoon.'), more('How this works elsewhere', 'Charging less at quiet times is meant to move some trips away from the crowd. It helps only those who can choose when they travel.'), { type: 'note', text: 'Test note: this is how a short notice looks under a question.', tone: 'info' }], r: [people], s: [940, 310, 720] },
];

const text = [
  { k: 'late-friend', c: 'relationships', q: 'Your friend is always 30 minutes late. Do you tell them the wrong time on purpose?', o: ['Yes, it works', 'No, that is lying', 'I am the late friend'], r: [people], s: [1310, 270, 880] },
  { k: 'cricket-only', c: 'sports', q: 'Does cricket leave enough room for other sports in India?', o: ['Yes', 'No', 'It pays for them'], r: [views(['A hockey coach', 'We win medals and lose sponsors.'], ['A cricket fan', 'Nobody stops people from watching other sports.']), people, ai] },
  { k: 'tipping', c: 'food', q: 'Do you tip delivery partners?', o: ['Every time', 'In bad weather', 'Rarely'] },
  { k: 'spoilers', c: 'entertainment', q: 'How long after release are spoilers fair?', o: ['One week', 'One month', 'Never', 'From day one'], change: true, r: [people], s: [520, 610, 480, 90] },
  { k: 'long-question', c: 'career', q: 'You are offered a job that pays 40% more but means moving to a city where you know nobody, with a team you have met only once. Do you take it?', o: ['Take it', 'Ask to work remotely first', 'Stay where I am'], r: [matters('Money is easy to compare. What you leave behind is not, and people weigh it very differently at 22 and at 42.'), people], s: [740, 1020, 390] },
];

const yesNo = [
  { k: 'shoes-off', c: 'relationships', q: 'Should guests take their shoes off?', f: 'yes_no', o: ['Yes', 'No'], r: [people], s: [2100, 190] },
  { k: 'ai-homework', c: 'tech', q: 'Is using AI for homework cheating?', f: 'yes_no', o: ['Yes', 'No'], r: [views(['A teacher', 'If the tool did the thinking, I am marking the tool.'], ['A student', 'It explains things nobody had time to explain to me.']), people, ai] },
  { k: 'free-hit', c: 'sports', q: 'Is the free hit good for cricket?', f: 'yes_no', o: ['Yes', 'No'] },
  { k: 'ban-autotune', c: 'entertainment', q: 'Autotune at live concerts: fine or not?', f: 'yes_no', o: ['Fine', 'Not fine'], r: [people], s: [360, 1150] },
  { k: 'closed-example', c: 'food', q: 'Is ketchup on pizza acceptable?', f: 'yes_no', o: ['Yes', 'No'], closed: true, r: [why('This vote is closed', 'A closed question opens on this side for everyone, including people who never voted.')], s: [640, 650] },
];

const multi = [
  { k: 'wake-up', c: 'trending', q: 'What is the first thing you do after waking up?', o: ['Check the phone', 'Drink water or chai', 'Exercise or pray', 'Go back to sleep'], r: [people], s: [1490, 620, 410, 530] },
  { k: 'two-crore', c: 'relationships', q: 'You win ₹2 crore. What comes first?', o: ['Clear family loans', 'Buy a home', 'Invest it', 'Tell nobody'], r: [people, ai], s: [770, 430, 560, 980] },
  { k: 'sponsored-example', c: 'tech', q: 'What matters most in your next phone?', o: ['Battery', 'Camera', 'Price', 'How long it gets updates'], sponsor: 'Test Brand', r: [people] },
  { k: 'boss-level', c: 'gaming', q: 'Stuck on a level for an hour. What now?', o: ['Keep trying', 'Watch a guide', 'Ask a friend', 'Uninstall'], closesIn: 2 },
  { k: 'best-invention', c: 'tech', q: 'Which everyday invention would be hardest to give up for a month?', o: ['Pressure cooker', 'Ceiling fan', 'Smartphone', 'Washing machine'], r: [facts(['Try it as a family', 'The answer often depends on who does the cooking and washing.']), people], s: [350, 870, 910, 480] },
];

const pictures = [
  { k: 'pick-holiday', c: 'trending', q: 'Pick your next holiday', f: 'image_choice', o: [['Mountains', 'mountains'], ['Beach', 'beach']], r: [people], s: [1120, 940] },
  { k: 'street-snack', c: 'food', q: 'One plate, one choice', f: 'image_choice', o: [['Samosa', 'samosa'], ['Pani puri', 'panipuri'], ['Momo', 'momo'], ['Dosa', 'dosa']], r: [people], s: [510, 1240, 460, 730] },
  { k: 'watch-final', c: 'sports', q: 'Where do you watch a final?', f: 'image_choice', o: [['Stadium', 'cricket'], ['Sofa', 'tv'], ['Phone', 'phone']] },
  { k: 'to-work', c: 'career', q: 'Best way to get to work?', f: 'image_choice', o: [['Train', 'train'], ['Bus', 'bus'], ['Auto', 'auto'], ['Stay home', 'office']], r: [people, ai], s: [620, 240, 190, 1310] },
  { k: 'festival-mood', c: 'relationships', q: 'Which festival brings your whole street together?', f: 'image_choice', o: [['Diwali', 'diya'], ['Holi', 'holi'], ['Makar Sankranti', 'kite'], ['Eid', 'eid']], r: [people], s: [980, 890, 420, 710] },
];

export const polls = { video, text, imageAudio, background, pictures, videoAudio, readMore, yesNo, voice, photo, multi, inside };

// Predictions. d = days until it closes. Generic events, so nobody mistakes
// them for a real fixture. "done" ones show a closed and an announced result.
const rule = (text) => [ctx(text)];
export const predictions = [
  { k: 'p-t20-winner', c: 'sports', f: 'winner', q: 'Who wins the next India vs Australia T20?', o: ['India', 'Australia', 'No result'], d: 5, pts: 20, img: 'cricket-poster' },
  { k: 'p-t20-runs', c: 'sports', f: 'exact_number', q: 'How many runs will the side batting first score?', cfg: { min: 60, max: 280, step: 1, unit: 'runs', tolerance: 10 }, d: 5, pts: 30, b: rule('Counted at the end of the first innings of the next India vs Australia T20.') },
  { k: 'p-rain-range', c: 'trending', f: 'numeric_range', q: 'How much rain will Mumbai get on the wettest day of the month?', cfg: { min: 0, max: 400, step: 5, unit: 'mm', max_width: 100 }, d: 12, pts: 30 },
  { k: 'p-film-opening', c: 'entertainment', f: 'range_choice', q: 'First-day collection of the next big festival film?', o: ['Under 20', '20 to 40', '40 to 60', 'Over 60'], cfg: { unit: '₹ crore' }, d: 20, pts: 20, b: [more('How this is decided', 'From the producer’s official first-day figure for India. If none is published within a week, the prediction is cancelled and nobody loses points.')] },
  { k: 'p-chess-winner', c: 'gaming', f: 'winner', q: 'Who takes the final game of the next title match?', o: ['White', 'Black', 'Draw'], d: 9, pts: 20 },
  { k: 'p-upi-count', c: 'tech', f: 'exact_number', q: 'How many billion UPI payments next month?', cfg: { min: 10, max: 40, step: 1, unit: 'billion', tolerance: 2 }, d: 15, pts: 30, b: [src(['Monthly UPI figures, NPCI', 'https://www.npci.org.in/'])] },
  { k: 'p-heat-range', c: 'trending', f: 'numeric_range', q: 'Lowest temperature in Delhi this week?', cfg: { min: -2, max: 20, step: 1, unit: '°C', max_width: 6 }, d: 4, pts: 20 },
  { k: 'p-medals', c: 'sports', f: 'range_choice', q: 'How many medals will India win at the next Asian-level event?', o: ['0 to 25', '26 to 60', '61 to 100', 'Over 100'], cfg: { unit: 'medals' }, d: 30, pts: 20 },
  { k: 'p-kabaddi-winner', c: 'sports', f: 'winner', q: 'Kabaddi final: who lifts the trophy?', o: ['Team Red', 'Team Blue'], d: 7, pts: 10 },
  { k: 'p-sixes', c: 'sports', f: 'exact_number', q: 'Total sixes in the next T20 final?', cfg: { min: 0, max: 45, step: 1, unit: 'sixes', tolerance: 2 }, d: 11, pts: 20 },
  { k: 'p-onion-range', c: 'food', f: 'numeric_range', q: 'Price of 1 kg onions in your city next month?', cfg: { min: 10, max: 150, step: 5, unit: '₹', max_width: 40 }, d: 18, pts: 20 },
  { k: 'p-run-chase', c: 'sports', f: 'range_choice', q: 'How many overs will the chase take?', o: ['Under 15', '15 to 18', '18 to 20', 'They fall short'], cfg: { unit: 'overs' }, d: 6, pts: 10 },
  { k: 'p-reality-winner', c: 'entertainment', f: 'winner', q: 'Who wins the singing show final?', o: ['The youngest finalist', 'The oldest finalist', 'Someone in between'], d: 13, pts: 20, img: 'cinema', b: [more('How this is decided', 'By the age each finalist gives on the show.')] },
  { k: 'p-trailer-views', c: 'entertainment', f: 'exact_number', q: 'Trailer views in the first 24 hours?', cfg: { min: 0, max: 200, step: 1, unit: 'million', tolerance: 5 }, d: 8, pts: 30 },
  { k: 'p-goals', c: 'sports', f: 'exact_number', q: 'How many goals in this weekend’s hockey final?', cfg: { min: 0, max: 15, step: 1, unit: 'goals', tolerance: 1 }, d: 3, pts: 10 },
  { k: 'p-speed-range', c: 'sports', f: 'numeric_range', q: 'Fastest ball of the next Test?', cfg: { min: 120, max: 165, step: 1, unit: 'km/h', max_width: 8 }, d: 10, pts: 30 },
  { k: 'p-game-sales', c: 'gaming', f: 'range_choice', q: 'Where will the next big mobile game peak in its first week?', o: ['Number 1', 'Top 10', 'Top 50', 'Lower'], d: 16, pts: 10 },
  { k: 'p-toss', c: 'sports', f: 'winner', q: 'Who wins the next toss?', o: ['Home side', 'Away side'], d: 3, pts: 10 },
  { k: 'p-monsoon-yesno', c: 'trending', f: 'yes_no', q: 'Will it rain in Chennai this weekend?', o: ['Yes', 'No'], d: 2, pts: 10 },
  { k: 'p-score', c: 'sports', f: 'score', q: 'Final score: Indian football’s next derby?', cfg: { team_a: 'Home', team_b: 'Away', max: 9, outcome_share: 50 }, d: 6, pts: 50 },
  { k: 'p-ranking', c: 'food', f: 'ranking', q: 'Rank these by how many orders they get on New Year’s Eve', cfg: { items: ['Biryani', 'Pizza', 'Momo', 'Cake'] }, d: 14, pts: 50 },
  { k: 'p-closed', c: 'sports', f: 'winner', q: 'Closed example: waiting for the result', o: ['Side A', 'Side B'], d: -1, pts: 10 },
  { k: 'p-resolved', c: 'sports', f: 'yes_no', q: 'Announced example: did the home side win?', o: ['Yes', 'No'], d: -2, pts: 10, result: 0 },
];
