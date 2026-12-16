-- DEMO content for testing every slide type. Built by build-demo.mjs: do not edit demo-seed.sql by hand.
-- Every question starts with "DEMO: ", with no votes, entries or prize. Remove it all with remove-demo.sql.
-- Blocks, settings and results go through the same checks as the admin editors.

-- ---------------------------------------------------------------- polls
do $do$
declare
  r record;
  v_poll uuid;
  v_seed text;
  v_blocks jsonb;
  v_clip int;
  v_caps jsonb;
  v_hour interval := interval '1 hour';
begin
  for r in
    select f[1] as kind, f[2] as cat, f[3] as q, string_to_array(f[4], ';') as opts, f[5] as caps,
           row_number() over (partition by f[1] order by ord) as n,
           array_position(array['text', 'photo', 'video', 'voice', 'yes_no', 'picture'], f[1]) as k
      from (select string_to_array(l, '|') as f, ord
              from regexp_split_to_table(btrim($demo$
text|trending|Chai or coffee for a late-night study session?|Chai;Coffee;Neither, energy drink
text|career|Would you take a 20% pay cut for a 4-day week?|Yes, instantly;Only for 10%;No, money matters more
text|tech|Which AI use do you rely on most?|Studying;Writing emails;Coding;I avoid AI
text|relationships|Best way to settle a fight with a friend?|Call them;Meet in person;Send a meme;Give it time
text|food|Best street food city in India?|Delhi;Mumbai;Kolkata;Indore
text|sports|Who is the best finisher in white-ball cricket?|MS Dhoni;Hardik Pandya;Rinku Singh;Glenn Maxwell
text|gaming|Mobile or PC for competitive gaming?|Mobile;PC;Console
text|entertainment|Theatre or OTT for a big release?|Theatre, always;OTT after 4 weeks;Depends on the film
text|career|Most useful skill for a fresher in 2027?|Communication;Excel and data;Coding;Sales
text|trending|Metro, bus or bike for the daily commute?|Metro;Bus;Bike;Work from home
text|tech|How long do you keep a smartphone?|1 year;2 to 3 years;4 years or more
text|relationships|Is it okay to check your partner’s phone?|Never;Only if they agree;If something feels off
text|food|Biryani: which style wins?|Hyderabadi;Lucknowi;Kolkata;Malabar
text|sports|Which sport should India invest in next?|Football;Hockey;Athletics;Chess
text|gaming|Best way to spend a free Sunday?|Gaming marathon;Sports outside;Binge a series;Sleep
text|entertainment|Remakes of old songs: yay or nay?|Love them;Only if done well;Leave classics alone
text|career|Government job or private job?|Government;Private;Start my own
text|trending|Best season to travel in India?|Winter;Monsoon;Spring;Summer in the hills
text|tech|UPI, card or cash for small shops?|UPI;Card;Cash
text|relationships|How many close friends does one really need?|1 or 2;3 to 5;More than 5
text|food|Breakfast of champions?|Poha;Idli dosa;Paratha;Bread omelette
text|sports|Test cricket: still the best format?|Yes, the real test;T20 is more fun;ODIs deserve love
text|gaming|Single player story or multiplayer?|Story;Multiplayer;Both equally
text|entertainment|Who should host the next big reality show?|A film star;A comedian;A creator;A sports star
text|career|Should college teach personal finance?|Yes, compulsory;As an elective;Not needed
text|trending|Weekend plan: mall, park or home?|Mall;Park;Home
text|tech|Should phones be banned in classrooms?|Yes;Only during class;No
text|relationships|Arranged or love marriage for your generation?|Love;Arranged;Mix of both
text|food|Spice level for the perfect meal?|Mild;Medium;Fiery
text|sports|Best IPL rivalry?|CSK vs MI;RCB vs CSK;KKR vs MI;Another one
photo|trending|Mountains or beaches for the next trip?|Mountains;Beaches
photo|food|Would you try a café that only serves millets?|Yes;Maybe once;No
photo|tech|Would you buy a foldable phone?|Yes;Too fragile;Too expensive
photo|entertainment|Big-screen action or small indie films?|Action;Indie;Both
photo|relationships|Best place for a first meeting?|Café;Park walk;Bookstore;Video call
photo|career|Office with a view or work from a café?|Office;Café;Home desk
photo|sports|Best place to watch a big match?|Stadium;Friends’ house;Sports bar;Alone at home
photo|gaming|Would you go to a gaming café again?|Yes;Only for tournaments;No
photo|trending|Old city lanes or new city skylines?|Old lanes;New skylines
photo|food|Rooftop dinner or roadside dhaba?|Rooftop;Dhaba
photo|tech|Should cities have more EV charging than petrol pumps by 2030?|Yes;Too soon;No
photo|entertainment|Concert or stand-up show?|Concert;Stand-up
photo|relationships|Solo trip or group trip?|Solo;With friends;With family
photo|career|Would you move cities for a dream job?|Yes;Only to a metro;No
photo|sports|Morning run or evening gym?|Morning run;Evening gym;Yoga at home
photo|gaming|Retro games or the latest releases?|Retro;Latest
photo|trending|Is your city’s weather getting harder to live with?|Yes, a lot;A little;Not really
photo|food|Homemade lunch box or canteen food?|Lunch box;Canteen
photo|tech|Drone deliveries in your area: exciting or worrying?|Exciting;Worrying;Both
photo|entertainment|Book or its film adaptation?|Book;Film
photo|relationships|Pets: dog or cat?|Dog;Cat;Both;Neither
photo|career|Startup hub of the future?|Bengaluru;Hyderabad;Pune;Ahmedabad
photo|sports|Which sport is most fun to play casually?|Cricket;Football;Badminton;Table tennis
photo|gaming|Should esports be a school sport?|Yes;As a club;No
photo|trending|Sunrise or sunset?|Sunrise;Sunset
photo|food|Best monsoon snack?|Pakoda;Bhutta;Samosa;Maggi
photo|tech|Smart glasses: future or fad?|Future;Fad
photo|entertainment|Old Bollywood or new Bollywood?|Old;New
photo|relationships|Plan everything or go with the flow on holidays?|Plan it all;Go with the flow
photo|career|Would you work for a company with no office at all?|Yes;No;For a while
video|entertainment|Animated films: only for kids?|Only for kids;For everyone
video|gaming|Which matters more in a game: story or graphics?|Story;Graphics;Gameplay
video|tech|Would you watch a film made entirely by AI?|Yes, curious;Only if it is good;Never
video|trending|Short reels or long videos?|Reels;Long videos;Podcasts
video|entertainment|Best genre for a weekend movie?|Comedy;Thriller;Romance;Fantasy
video|sports|Slow-motion replays: more or fewer?|More;Fewer;Just right
video|gaming|Cutscenes: watch or skip?|Watch;Skip
video|tech|Do you watch videos at 1.5x speed?|Always;Sometimes;Never
video|trending|Subtitles on even in your own language?|Always;Sometimes;Never
video|entertainment|Should cinemas bring back intermissions everywhere?|Yes;No
video|relationships|Watch a series together or separately?|Together;Separately;Depends
video|food|Cooking videos: do you actually cook after?|Yes;Sometimes;Never
video|career|Video interviews or in-person interviews?|Video;In person
video|sports|Should every school match be live-streamed?|Yes;Only finals;No
video|gaming|Would you watch a game stream over a film?|Yes;No
video|tech|Vertical video or horizontal video?|Vertical;Horizontal
video|trending|Unboxing videos: useful or pointless?|Useful;Pointless
video|entertainment|Sequels: exciting or tiring?|Exciting;Tiring
video|relationships|Video call or voice call with family?|Video;Voice
video|food|Food vlogs: trust them for restaurant picks?|Yes;Sometimes;No
video|career|Would you post a video résumé?|Yes;No;Maybe
video|sports|Best camera angle for cricket?|Bowler’s end;Side on;Spider cam
video|gaming|Speedruns: impressive or boring to watch?|Impressive;Boring
video|tech|Do you skip ads when you can?|Always;Sometimes;Never
video|trending|Nature documentaries or travel vlogs?|Documentaries;Travel vlogs
video|entertainment|Background score or songs in films?|Background score;Songs
video|relationships|Share videos with friends daily?|Yes;Weekly;Rarely
video|food|Recipe in a video or written down?|Video;Written
video|career|Online course videos: finish them or abandon?|Finish;Abandon halfway
video|sports|Live match or highlights?|Live;Highlights
voice|trending|Should cities ban honking near schools?|Yes;Only at school hours;No|0,3.45,Imagine your morning drive past a school.;3.7,6.74,Every vehicle is honking at once.;6.98,10.44,Should cities ban honking near schools?
voice|career|Should interns always be paid?|Yes, always;Only after a month;No|0,2.6,Internships help students learn.;2.84,5.49,But many interns work for free.;5.74,8.28,Should interns always be paid?
voice|food|Should restaurants show calories on the menu?|Yes;Only for big chains;No|0,3.86,You open a menu and see the calories next to every dish.;4.11,6.82,Helpful, or a mood killer?;7.08,10.22,Should restaurants show calories on the menu?
voice|tech|Would you trust a self-driving auto-rickshaw?|Yes;After a year of trials;Never|0,3.56,Picture an auto-rickshaw with no driver.;3.82,6.75,It picks you up and drops you home.;7,9.02,Would you trust it?
voice|relationships|Is texting back late rude?|Yes;Depends on the person;No|0,2.5,You sent a message hours ago.;2.74,6.08,The blue ticks are there, but no reply.;6.32,8.68,Is texting back late rude?
voice|sports|Should India host the Olympics?|Yes;Not yet;No|0,2.86,Hosting the Olympics costs a lot.;3.1,6.18,It can also change a city for decades.;6.43,9.03,Should India host the Olympics?
voice|gaming|Should games have a daily time limit for teens?|Yes;Parents should decide;No|0,4.34,Some countries limit how long teens can play online.;4.59,6.96,Should India do the same?
voice|entertainment|Should film tickets cost the same everywhere?|Yes;No|0,3.96,A ticket costs very different amounts in different cities.;4.2,7.38,Should film tickets cost the same everywhere?
voice|trending|Should offices start later in summer?|Yes;No;Work from home instead|0,2.77,Summers are getting hotter every year.;3.02,6.45,Should offices start later in the hottest months?
voice|career|Is a gap year a good idea after school?|Yes;Only with a plan;No|0,3.62,Some students take a year off before college.;3.87,7.6,They travel, work or learn something new.;7.86,10.42,Is a gap year a good idea?
voice|food|Should schools serve only healthy snacks?|Yes;Mostly;No|0,3.45,School canteens sell chips and soft drinks.;3.7,6.52,Should they serve only healthy snacks?
voice|tech|Should social media need age checks?|Yes;Only for under 16;No|0,3.3,Young children are on social media every day.;3.56,6.8,Should apps check your age before you sign up?
voice|relationships|Should couples share passwords?|Yes;Only for emergencies;No|0,3.25,Some couples share every password.;3.5,6.41,Others keep their phones private.;6.66,9.67,Should couples share passwords?
voice|sports|Should yoga be a competitive sport?|Yes;No|0,2.7,Yoga is about calm and balance.;2.94,5.36,But some want medals for it.;5.62,8.32,Should yoga be a competitive sport?
voice|gaming|Should game stores show the real odds of loot boxes?|Yes;No|0,3.48,Loot boxes hide the chances of winning rare items.;3.74,6.29,Should stores show the real odds?
voice|entertainment|Should award shows let the public vote?|Yes;Partly;No|0,3.04,Award shows are judged by juries.;3.3,6,Should the public get a vote too?
voice|trending|Should every building have rainwater harvesting?|Yes;Only new buildings;No|0,3.34,Many cities run short of water every summer.;3.59,6.43,Should every building collect rainwater?
voice|career|Should salaries be shown in job posts?|Yes;A range is enough;No|0,2.78,Many job posts hide the salary.;3.03,5.55,Should every job post show it?
voice|food|Should single-use plastic cutlery be banned?|Yes;Phase it out;No|0,3.9,Plastic spoons are used once and thrown away.;4.16,6.1,Should they be banned?
voice|tech|Should phones last at least five years?|Yes;No|0,2.98,Phones slow down after a few years.;3.24,6.39,Should makers support them for at least five?
voice|relationships|Should parents limit screen time for teenagers?|Yes;Set it together;No|0,2.96,Teenagers spend hours on their phones.;3.2,5.52,Should parents set limits?
voice|sports|Should school sports be graded like exams?|Yes;No|0,3.31,Sports build fitness and teamwork.;3.56,7.2,Should schools grade them like other subjects?
voice|gaming|Should esports players get sports quota jobs?|Yes;No;Only at the national level|0,3.22,Athletes can get jobs through sports quota.;3.46,6.07,Should top esports players too?
voice|entertainment|Should OTT shows have age ratings like films?|Yes;They already do;No|0,2.72,Streaming shows reach every home.;2.96,5.69,Should they carry clear age ratings?
voice|trending|Should cities have car-free Sundays?|Yes;Once a month;No|0,3.98,Some cities close roads to cars on Sundays.;4.24,7.41,People walk, cycle and play.;7.66,9.92,Should your city do it?
voice|career|Should there be a right to disconnect after work?|Yes;No|0,3.16,Your phone pings with work messages at night.;3.4,5.92,Should there be a right to disconnect?
voice|food|Should street food vendors get licences more easily?|Yes;No|0,2.86,Street food feeds millions every day.;3.12,6.16,Should vendors get licences more easily?
voice|tech|Should AI-made images carry a label?|Yes;Only in ads and news;No|0,3.48,AI can now make photos that look real.;3.74,6.02,Should they carry a label?
voice|relationships|Is it okay to skip a wedding invite?|Yes;Only with a reason;No|0,3.12,Wedding season brings many invitations.;3.38,5.7,Is it okay to skip one?
voice|sports|Should women’s cricket get equal prize money?|Yes;No|0,3.04,Match fees are now equal in some boards.;3.3,5.85,Should prize money be equal too?
yes_no|trending|Do you still carry cash every day?|Yes;No
yes_no|career|Would you take a job with no weekends for double pay?|Yes;No
yes_no|tech|Do you read app permissions before tapping Allow?|Yes;No
yes_no|relationships|Have you ever ghosted someone?|Yes;No
yes_no|food|Is pineapple on pizza acceptable?|Yes;No
yes_no|sports|Should the IPL have two seasons a year?|Yes;No
yes_no|gaming|Have you ever bought an in-game item?|Yes;No
yes_no|entertainment|Do you watch the credits after a film?|Yes;No
yes_no|trending|Do you make New Year resolutions?|Yes;No
yes_no|career|Would you return to office five days a week?|Yes;No
yes_no|tech|Do you use the same password on more than one site?|Yes;No
yes_no|relationships|Do you reply to every family group message?|Yes;No
yes_no|food|Can you eat without a phone in front of you?|Yes;No
yes_no|sports|Do you play any sport every week?|Yes;No
yes_no|gaming|Have you rage-quit a game this month?|Yes;No
yes_no|entertainment|Have you rewatched a series more than twice?|Yes;No
yes_no|trending|Do you check the weather before leaving home?|Yes;No
yes_no|career|Would you work for a company you have never heard of?|Yes;No
yes_no|tech|Do you back up your phone?|Yes;No
yes_no|relationships|Do you remember your friends’ birthdays without reminders?|Yes;No
yes_no|food|Do you cook at least once a week?|Yes;No
yes_no|sports|Should cricket have a shot clock?|Yes;No
yes_no|gaming|Do you play games on your commute?|Yes;No
yes_no|entertainment|Do you trust film reviews?|Yes;No
yes_no|trending|Do you use a reusable water bottle?|Yes;No
yes_no|career|Have you ever asked for a raise?|Yes;No
yes_no|tech|Would you wear a smart ring?|Yes;No
yes_no|relationships|Do you call your parents every day?|Yes;No
yes_no|food|Do you finish everything on your plate?|Yes;No
yes_no|sports|Would you run a marathon this year?|Yes;No
picture|trending|Pick your dream weekend view|Hills;Sea;Desert;Forest
picture|food|Pick a dessert|Gulab jamun;Rasmalai;Jalebi;Kulfi
picture|tech|Pick your work setup|Laptop only;Two monitors;Tablet;Phone
picture|entertainment|Pick a movie night snack|Popcorn;Nachos;Samosa;Chocolate
picture|relationships|Pick a date-night idea|Dinner out;Movie;Long walk;Cook together
picture|career|Pick your ideal office|Glass tower;Co-working space;Home;Beach café
picture|sports|Pick a sport to learn|Tennis;Swimming;Climbing;Boxing
picture|gaming|Pick a game world|Space;Fantasy kingdom;Modern city;Wild west
picture|trending|Pick a city to live in|Mumbai;Bengaluru;Jaipur;Kochi
picture|food|Pick a chai partner|Biscuit;Rusk;Samosa;Bun maska
picture|tech|Pick a gadget for a long trip|Power bank;Earbuds;E-reader;Camera
picture|entertainment|Pick a festival to attend|Music fest;Food fest;Literature fest;Comic con
picture|relationships|Pick a family trip|Hill station;Beach resort;Pilgrimage;Road trip
picture|career|Pick a side hustle|Freelancing;Tutoring;Selling online;Content creation
picture|sports|Pick a stadium to visit|Eden Gardens;Wankhede;Chepauk;Narendra Modi Stadium
picture|gaming|Pick a controller|Keyboard and mouse;Gamepad;Touchscreen;Motion controller
picture|trending|Pick a way to beat the heat|Pool;Air cooler;Hill trip;Nimbu pani
picture|food|Pick a thali|Gujarati;Rajasthani;South Indian;Bengali
picture|tech|Pick a phone colour|Black;White;Blue;Green
picture|entertainment|Pick a concert seat|Front row;Middle;Balcony;Watching online
picture|relationships|Pick a gift|Flowers;Handwritten letter;Gadget;Experience
picture|career|Pick a commute|Walk;Cycle;Metro;Car
picture|sports|Pick a match ball|Cricket ball;Football;Basketball;Shuttlecock
picture|gaming|Pick a team role|Leader;Support;Attacker;Sniper
picture|trending|Pick a festival|Diwali;Holi;Eid;Christmas
picture|food|Pick a breakfast|Dosa;Poha;Aloo paratha;Upma
picture|tech|Pick a smart home gadget|Smart speaker;Robot vacuum;Smart bulb;Video doorbell
picture|entertainment|Pick a cinema|Single screen;Multiplex;IMAX;Drive-in
picture|relationships|Pick a weekend with friends|Game night;Trek;Café hopping;Movie marathon
picture|career|Pick a work schedule|9 to 5;Early bird;Night owl;Flexible
election|trending|Which demo party would you pick for the student council?|Party A;Party B;Party C;None of these
closed|food|Which demo snack wins this closed poll?|Snack A;Snack B
scheduled|tech|Is this scheduled demo poll visible yet?|Yes;No
draft|career|Is this draft demo poll only visible to admins?|Yes;No
$demo$, E' \r\n'), E'\r?\n') with ordinality as t(l, ord)) s
  loop
    v_seed := 'kb-' || r.kind || r.n;
    v_clip := (r.n - 1) % 3;

    v_blocks := case r.n % 6
      when 1 then '[{"type":"context","text":"DEMO context: a short background line shown under the question."}]'
      when 2 then '[{"type":"read_more","title":"Read more","text":"DEMO text that opens in place. It is here to test longer reading inside a slide, so it runs to a few sentences. Nothing in it is a real fact or claim."}]'
      when 3 then '[{"type":"sources","items":[{"label":"Demo source","url":"https://example.com"}]}]'
      when 4 then '[{"type":"gallery","images":[{"url":"https://picsum.photos/seed/kb-g1/600/400","alt":"Demo photo 1"},{"url":"https://picsum.photos/seed/kb-g2/600/400","alt":"Demo photo 2"},{"url":"https://picsum.photos/seed/kb-g3/600/400","alt":"Demo photo 3"}]}]'
      when 5 then '[{"type":"note","text":"DEMO note: use this for a correction or an update.","tone":"info"}]'
      else '[]' end::jsonb;
    if r.kind = 'video' then
      v_blocks := jsonb_build_array(jsonb_build_object('type', 'sources', 'items', jsonb_build_array(jsonb_build_object(
        'label', (array['Clip: Big Buck Bunny, Blender Foundation (CC BY)', 'Clip: Jellyfish, test-videos.co.uk', 'Clip: Sintel, Blender Foundation (CC BY)'])[v_clip + 1],
        'url', 'https://test-videos.co.uk/'))));
    end if;

    select coalesce(jsonb_agg(jsonb_build_object('start', split_part(c, ',', 1)::numeric, 'end', split_part(c, ',', 2)::numeric,
                                                 'text', regexp_replace(c, '^[^,]*,[^,]*,', '')) order by o), '[]'::jsonb)
      into v_caps from unnest(string_to_array(r.caps, ';')) with ordinality as x(c, o);

    insert into public.polls (question, slug, category_id, status, scheduled_at, published_at, closes_at,
                              is_sponsored, sponsor_name, sponsor_note, is_election, allow_vote_change,
                              image_url, video_url, audio_url, audio_captions, content_blocks, layout, poll_format)
    select 'DEMO: ' || r.q, private.slugify('DEMO: ' || r.q), c.id,
           case r.kind when 'draft' then 'draft' when 'scheduled' then 'scheduled' else 'published' end,
           case when r.kind = 'scheduled' then now() + interval '3 days' end,
           -- Types take turns in the feed: text, photo, video, voice, yes/no, picture, text, ...
           case when r.kind not in ('draft', 'scheduled') then now() - ((r.n - 1) * 6 + coalesce(r.k, 7)) * interval '1 minute' end,
           case when r.kind = 'closed' then now() - v_hour when r.n % 6 = 0 then now() + interval '2 days' end,
           r.n = 10, case when r.n = 10 then 'Demo Brand' end, case when r.n = 10 then 'DEMO sponsor for testing. Not a real brand.' end,
           r.kind = 'election', r.n % 5 = 0,
           case when r.kind = 'photo' or (r.kind = 'yes_no' and r.n % 2 = 0) then 'https://picsum.photos/seed/' || v_seed || '/900/1200' end,
           case when r.kind = 'video' then 'https://test-videos.co.uk/vids/' ||
             (array['bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4', 'jellyfish/mp4/h264/360/Jellyfish_360_10s_1MB.mp4', 'sintel/mp4/h264/360/Sintel_360_10s_1MB.mp4'])[v_clip + 1] end,
           case when r.kind = 'voice' then 'http://localhost:5173/demo-media/voice/v' || lpad(r.n::text, 2, '0') || '.wav' end,
           v_caps, private.clean_blocks(v_blocks),
           case r.kind when 'text' then 'poster' when 'photo' then 'photo' when 'video' then 'full' when 'voice' then 'audio' else 'auto' end,
           case r.kind when 'yes_no' then 'yes_no' when 'picture' then 'image_choice' else 'choice' end
      from public.categories c where c.slug = r.cat
    returning id into strict v_poll;

    insert into public.poll_options (poll_id, option_text, display_order, image_url)
    select v_poll, o, i - 1, case when r.kind = 'picture' then 'https://picsum.photos/seed/' || v_seed || '-' || i || '/600/600' end
      from unnest(r.opts) with ordinality as x(o, i);
  end loop;
end
$do$;

-- ---------------------------------------------------------- predictions
-- Per format: 26 open, 2 closed and waiting for a result, 1 with a demo result, 1 cancelled.
do $do$
declare
  r record;
  v_pr public.predictions;
  v_cfg jsonb;
  v_blocks jsonb;
  v_result jsonb;
  v_choice boolean;
begin
  for r in
    select f[1] as format, f[2] as cat, f[3] as q, string_to_array(f[4], ';') as a, f[5] as unit,
           row_number() over (partition by f[1] order by ord) as n
      from (select string_to_array(l, '|') as f, ord
              from regexp_split_to_table(btrim($demo$
winner|sports|Who will win: India vs Australia?|India;Australia;Draw or no result
winner|sports|Who will win: India vs England?|India;England
winner|sports|Who will win: India vs Pakistan?|India;Pakistan
winner|sports|Who will win: India vs South Africa?|India;South Africa
winner|sports|Who will win: India vs New Zealand?|India;New Zealand;Draw or no result
winner|sports|Who will win: Mumbai vs Chennai?|Mumbai;Chennai
winner|sports|Who will win: Bengaluru vs Kolkata?|Bengaluru;Kolkata
winner|sports|Who will win: Delhi vs Hyderabad?|Delhi;Hyderabad
winner|sports|Who will win: Rajasthan vs Punjab?|Rajasthan;Punjab;Draw or no result
winner|sports|Who will win: Gujarat vs Lucknow?|Gujarat;Lucknow
winner|sports|Who will win: Bengal vs Kerala?|Bengal;Kerala
winner|sports|Who will win: Goa vs Mizoram?|Goa;Mizoram
winner|sports|Who will win: Patna Pirates vs Puneri Paltan?|Patna Pirates;Puneri Paltan;Draw or no result
winner|sports|Who will win: Jaipur Pink Panthers vs Bengal Warriors?|Jaipur Pink Panthers;Bengal Warriors
winner|sports|Who will win: Team Alpha vs Team Nova?|Team Alpha;Team Nova
winner|sports|Who will win: Red Rhinos vs Blue Hawks?|Red Rhinos;Blue Hawks
winner|sports|Who will win: Mohun Bagan vs East Bengal?|Mohun Bagan;East Bengal;Draw or no result
winner|sports|Who will win: Bengaluru FC vs Mumbai City?|Bengaluru FC;Mumbai City
winner|sports|Who will win: Kerala Blasters vs Chennaiyin?|Kerala Blasters;Chennaiyin
winner|sports|Who will win: Odisha FC vs Jamshedpur?|Odisha FC;Jamshedpur
winner|sports|Who will win: Sri Lanka vs Bangladesh?|Sri Lanka;Bangladesh;Draw or no result
winner|sports|Who will win: West Indies vs Afghanistan?|West Indies;Afghanistan
winner|sports|Who will win: Hockey India vs Belgium?|Hockey India;Belgium
winner|sports|Who will win: India A vs England Lions?|India A;England Lions
winner|sports|Who will win: North Zone vs South Zone?|North Zone;South Zone;Draw or no result
winner|gaming|Who will win: East Zone vs West Zone?|East Zone;West Zone
winner|gaming|Who will win: Team Phoenix vs Team Titan?|Team Phoenix;Team Titan
winner|gaming|Who will win: Hyderabad Hawks vs Pune Panthers?|Hyderabad Hawks;Pune Panthers
winner|gaming|Who will win: Delhi Dynamos vs Goa Gladiators?|Delhi Dynamos;Goa Gladiators;Draw or no result
winner|gaming|Who will win: Chess Club A vs Chess Club B?|Chess Club A;Chess Club B
yes_no|sports|Will it rain in Mumbai on New Year’s Eve?|Yes;No
yes_no|entertainment|Will a hundred be scored in the next India Test?|Yes;No
yes_no|tech|Will petrol prices drop this month?|Yes;No
yes_no|gaming|Will the next big film release cross ₹100 crore in its first weekend?|Yes;No
yes_no|trending|Will a new phone launch with a 7,000 mAh battery this quarter?|Yes;No
yes_no|career|Will the Sensex close higher this Friday?|Yes;No
yes_no|food|Will Delhi’s air quality be “good” on any day next week?|Yes;No
yes_no|relationships|Will a spinner take five wickets in the next Test?|Yes;No
yes_no|sports|Will the next IPL auction set a new record bid?|Yes;No
yes_no|entertainment|Will a top streaming show get a new season announced this month?|Yes;No
yes_no|tech|Will a hat-trick be taken in the next T20 series?|Yes;No
yes_no|gaming|Will the metro extension open on schedule?|Yes;No
yes_no|trending|Will a new esports title get an India league this year?|Yes;No
yes_no|career|Will onion prices go up next month?|Yes;No
yes_no|food|Will the next ISRO launch go ahead on its first date?|Yes;No
yes_no|relationships|Will a debutant score fifty in the next ODI?|Yes;No
yes_no|sports|Will Bengaluru get more than 50 mm of rain next week?|Yes;No
yes_no|entertainment|Will a viral reel trend hit a million posts this week?|Yes;No
yes_no|tech|Will a match go to a Super Over this season?|Yes;No
yes_no|gaming|Will the gold price cross its record this month?|Yes;No
yes_no|trending|Will a big tech company announce an India data centre this quarter?|Yes;No
yes_no|career|Will the next derby end in a draw?|Yes;No
yes_no|food|Will a woman cricketer top the next player rankings?|Yes;No
yes_no|relationships|Will a new food delivery app launch in your city this year?|Yes;No
yes_no|sports|Will the next Test finish inside four days?|Yes;No
yes_no|entertainment|Will a 200-plus total be chased in the next IPL week?|Yes;No
yes_no|tech|Will the hockey team win its next match?|Yes;No
yes_no|gaming|Will the train ticket booking site crash on Tatkal day?|Yes;No
yes_no|trending|Will a song from a new film top the charts this week?|Yes;No
yes_no|career|Will it be sunny in Chennai on Pongal?|Yes;No
choice|sports|Who will be player of the match in the next India ODI?|A batter;A bowler;An all-rounder;A wicketkeeper
choice|entertainment|Which film will earn the most this weekend?|The action film;The comedy;The romance;The horror film
choice|tech|Which phone brand will sell the most next quarter?|Brand A;Brand B;Brand C;Brand D;Another brand
choice|gaming|Which city will be hottest tomorrow?|Delhi;Nagpur;Jaipur;Ahmedabad
choice|trending|Who will top the batting chart this series?|Opener;Number 3;Middle order;Lower order
choice|career|Which team will finish top of the table?|Mumbai;Chennai;Kolkata;Rajasthan;Another team
choice|food|Which game will top the download charts this week?|Battle royale;Racing game;Puzzle game;Cricket game
choice|relationships|Which song will trend most on reels this week?|Dance track;Romantic song;Rap song;Old classic remix
choice|sports|Which sector will gain most on the market this week?|IT;Banking;Pharma;Auto
choice|entertainment|How will the next India innings end?|All out;Declared;Overs finished;Target chased
choice|tech|Which state will win the most medals at the next national games?|Maharashtra;Haryana;Karnataka;Services;Another
choice|gaming|Which show will top OTT charts this week?|Crime drama;Reality show;Comedy series;Documentary
choice|trending|Which mode will most people use for Diwali travel?|Train;Bus;Flight;Own vehicle
choice|career|Which esports team will win the next major?|Team Alpha;Team Nova;Team Titan;Team Phoenix
choice|food|Which fruit will be cheapest next month?|Banana;Apple;Mango;Papaya
choice|relationships|Who will take the most wickets this series?|Fast bowler;Spinner;All-rounder
choice|sports|Which month will see the most rain in your city?|June;July;August;September
choice|entertainment|What will the next big trend on campus be?|A fashion trend;An app;A game;A food item
choice|tech|Which award will the big film win?|Best film;Best actor;Best music;None
choice|gaming|Which team will hit the most sixes this season?|Mumbai;Bengaluru;Kolkata;Punjab
choice|trending|Which smartphone feature will be launched most this year?|Faster charging;Better cameras;AI features;Bigger batteries
choice|career|Which cuisine will be most ordered this weekend?|North Indian;Chinese;South Indian;Pizza
choice|food|Who will win the next chess tournament?|Player A;Player B;Player C;Player D
choice|relationships|Which footballer will score first in the derby?|A striker;A midfielder;A defender;No goal
choice|sports|What will most people do on the long weekend?|Travel;Stay home;Visit family;Work
choice|entertainment|Which car type will sell most this month?|SUV;Hatchback;Sedan;Electric
choice|tech|Which day will the new trailer get most views?|Day 1;Day 2;Day 3;Later
choice|gaming|Which team will win the toss more this series?|India;Australia;Equal
choice|trending|Which kind of goal will decide the final?|Header;Long shot;Penalty;Own goal
choice|career|Which app category will grow fastest this year?|Finance;Health;Education;Shopping
range_choice|sports|How many runs will India score in the next ODI?|200 to 249;250 to 299;300 to 349;350 to 399;400 or more|runs
range_choice|sports|How many sixes will be hit in the next IPL match?|0 to 4;5 to 9;10 to 14;15 to 19;20 or more|sixes
range_choice|tech|How many wickets will spinners take in the next Test?|0 to 3;4 to 7;8 to 11;12 to 15;16 or more|wickets
range_choice|sports|How many goals in the next ISL weekend?|0 to 4;5 to 9;10 to 14;15 or more|goals
range_choice|sports|How many crores will the big film earn on day one?|0 to 19;20 to 39;40 to 59;60 to 79;80 or more|crore
range_choice|career|How hot will Delhi get tomorrow?|30 to 32;33 to 35;36 to 38;39 to 41;42 or more|°C
range_choice|sports|How many players will be sold at the auction?|40 to 49;50 to 59;60 to 69;70 to 79;80 or more|players
range_choice|sports|How many points will the kabaddi winner score?|20 to 29;30 to 39;40 to 49;50 or more|points
range_choice|sports|How many overs will the next T20 chase take?|10 to 12;13 to 15;16 to 18;19 or more|overs
range_choice|sports|How many medals will India win at the next Asian event?|0 to 24;25 to 49;50 to 74;75 to 99;100 or more|medals
range_choice|sports|How many minutes will the next Test session last?|100 to 109;110 to 119;120 to 129;130 or more|minutes
range_choice|gaming|How many centuries in the next series?|0 to 1;2 to 3;4 to 5;6 or more|centuries
range_choice|sports|How much rain will Mumbai get this week?|0 to 49;50 to 99;100 to 149;150 to 199;200 or more|mm
range_choice|sports|How many views will the new trailer get in 24 hours?|0 to 9;10 to 19;20 to 29;30 to 39;40 or more|million
range_choice|food|How many fours in the next IPL match?|10 to 19;20 to 29;30 to 39;40 or more|fours
range_choice|sports|How many extras in the next ODI innings?|0 to 5;6 to 11;12 to 17;18 to 23;24 or more|extras
range_choice|sports|How many runs will the opening stand make?|0 to 24;25 to 49;50 to 74;75 to 99;100 or more|runs
range_choice|entertainment|How many kills will the winning squad get?|0 to 9;10 to 19;20 to 29;30 or more|kills
range_choice|sports|How long will the next football match’s added time be?|0 to 2;3 to 5;6 to 8;9 or more|minutes
range_choice|sports|How many points will the Sensex move on Monday?|0 to 199;200 to 399;400 to 599;600 or more|points
range_choice|trending|How many people will attend the final?|20 to 29;30 to 39;40 to 49;50 to 59;60 or more|thousand
range_choice|sports|How many reviews will the new phone get in a week?|0 to 499;500 to 999;1000 to 1499;1500 or more|reviews
range_choice|sports|How many maidens in the next Test day?|0 to 4;5 to 9;10 to 14;15 or more|maidens
range_choice|relationships|How many runs will the top scorer make?|0 to 39;40 to 79;80 to 119;120 or more|runs
range_choice|sports|How many hours will the city get sunshine tomorrow?|0 to 2;3 to 5;6 to 8;9 or more|hours
range_choice|sports|How many corners in the derby?|0 to 3;4 to 7;8 to 11;12 or more|corners
range_choice|tech|How many ducks in the next series?|0 to 1;2 to 3;4 to 5;6 or more|ducks
range_choice|sports|How many runs in the powerplay?|20 to 34;35 to 49;50 to 64;65 to 79;80 or more|runs
range_choice|sports|How many stalls at the food festival?|50 to 74;75 to 99;100 to 124;125 or more|stalls
range_choice|career|How many teams will qualify from your group?|1;2;3 or more|teams
custom|sports|Which of these will happen in the next India match?|A century;A five-wicket haul;A run out;A stumping;A no-ball for overstepping
custom|entertainment|Which of these will the new phone launch include?|Fast charging;A new chip;A price drop;A new colour
custom|tech|Which of these will happen at the film launch?|A song release;A trailer;A release date;A sequel tease
custom|gaming|Which of these will happen this monsoon in your city?|Waterlogging;School holidays;A power cut;A cool week
custom|trending|Which of these will the budget mention?|Startups;Farmers;Railways;Electric vehicles;Taxes
custom|career|Which events will the final see?|A red card;A penalty;Extra time;A hat-trick
custom|food|Which of these will trend online this week?|A cricket moment;A film;A meme;A recipe
custom|relationships|Which will the gaming expo reveal?|A new console;A sequel;An Indian game;A price cut
custom|sports|Which records could fall this season?|Most sixes;Highest total;Fastest fifty;Best bowling
custom|entertainment|Which of these will the auction see?|A ₹20 crore bid;An uncapped star;A bidding war;A surprise unsold player
custom|tech|Which festival dishes will sell out first?|Modak;Ladoo;Barfi;Chakli
custom|gaming|Which will the company announce?|Hiring;A new office;A new product;Layoffs
custom|trending|Which will the weather office warn about?|Heatwave;Heavy rain;Fog;Cyclone
custom|career|Which will happen at the awards night?|A surprise winner;A tie;A walkout;A record win
custom|food|Which will the new season of the show bring?|New cast;New city;Old villain;Longer episodes
custom|relationships|Which will the metro add this year?|New line;More trains;Later hours;Cheaper passes
custom|sports|Which of these will a team do in the derby?|Score first;Get a red card;Miss a penalty;Keep a clean sheet
custom|entertainment|Which of these will happen on Diwali night?|Rain;Smog alert;Power cut;Record sales
custom|tech|Which items will be cheaper next month?|Tomatoes;Onions;Potatoes;Rice
custom|gaming|Which will the cricket board announce?|New captain;New coach;New tour;New format
custom|trending|Which will be in the next phone update?|New emojis;Battery fixes;New camera mode;Bugs
custom|career|Which of these will the chess final see?|A draw;A blunder;A time scramble;A tie-break
custom|food|Which stars will appear at the premiere?|The lead pair;The director;A cricketer;A surprise guest
custom|relationships|Which will the kabaddi final have?|A super tackle;A super raid;An all out;A tie
custom|sports|Which will the city marathon see?|Course record;Rain;50,000 runners;A celebrity runner
custom|entertainment|Which will a new café in town serve?|Filter coffee;Bubble tea;Millet snacks;Vegan cakes
custom|tech|Which will the school results show?|Higher pass rate;More toppers;Girls ahead;A perfect score
custom|gaming|Which will the esports final include?|A comeback;A clean sweep;A record kill count;A tech pause
custom|trending|Which will the train timetable change?|New trains;Faster trains;Fewer stops;New names
custom|career|Which will happen in the Test this week?|A follow-on;A declaration;A rain delay;A result on day 5
exact_number|sports|How many runs will India score in the next T20?|80;260;1;runs;10
exact_number|entertainment|How many sixes in the next IPL final?|0;40;1;sixes;2
exact_number|sports|What will be the top temperature in Delhi tomorrow?|20;50;0.5;°C;1
exact_number|gaming|How many goals will the top scorer have this season?|0;40;1;goals;2
exact_number|sports|How many crore will the film earn in week one?|0;500;1;crore;20
exact_number|career|How many wickets will the top bowler take this series?|0;30;1;wickets;1
exact_number|sports|How many million views will the trailer get in a day?|0;100;1;million;5
exact_number|relationships|How many points will the kabaddi raider score?|0;40;1;points;2
exact_number|sports|How many runs will the opener score?|0;200;1;runs;10
exact_number|entertainment|How many medals will India win?|0;150;1;medals;5
exact_number|sports|How many hours of rain will Mumbai get on Sunday?|0;24;1;hours;2
exact_number|gaming|How many teams will enter the gaming cup?|8;128;1;teams;8
exact_number|sports|How many overs will the chase take?|1;20;0.1;overs;1
exact_number|career|How many app downloads (in lakh) in launch week?|0;100;1;lakh;5
exact_number|sports|What will the Sensex close at on Friday (in thousands)?|60;100;0.1;thousand;0.5
exact_number|relationships|How many runs in the last over?|0;36;1;runs;2
exact_number|sports|How many people (in thousands) will attend the concert?|1;100;1;thousand;5
exact_number|entertainment|How many centuries will be scored this season?|0;20;1;centuries;1
exact_number|sports|How many extras will be bowled in the final?|0;40;1;extras;3
exact_number|gaming|How many minutes will the film run?|90;220;1;minutes;5
exact_number|sports|How many goals in the whole derby?|0;10;1;goals;0
exact_number|career|How many players will be sold at auction?|30;120;1;players;5
exact_number|sports|How much will a litre of milk cost next month?|40;90;1;₹;2
exact_number|relationships|How many runs will the winning margin be?|1;200;1;runs;5
exact_number|sports|How many reels will use the new song this week (in lakh)?|0;50;1;lakh;2
exact_number|entertainment|How many days will the Test last?|1;5;1;days;0
exact_number|sports|How many aces in the tennis final?|0;60;1;aces;3
exact_number|gaming|How many rounds in the chess tie-break?|1;10;1;rounds;0
exact_number|sports|How many seats will the new train have?|300;1500;10;seats;50
exact_number|career|How many kills will the MVP have?|0;40;1;kills;2
numeric_range|sports|How many runs will India score in the next T20 (give a range)?|80;260;1;runs;30
numeric_range|entertainment|How many sixes in the next IPL final (give a range)?|0;40;1;sixes;10
numeric_range|sports|What will be the top temperature in Delhi tomorrow (give a range)?|20;50;0.5;°C;5
numeric_range|gaming|How many goals will the top scorer have this season (give a range)?|0;40;1;goals;10
numeric_range|sports|How many crore will the film earn in week one (give a range)?|0;500;1;crore;83.3
numeric_range|career|How many wickets will the top bowler take this series (give a range)?|0;30;1;wickets;7.5
numeric_range|sports|How many million views will the trailer get in a day (give a range)?|0;100;1;million;16.7
numeric_range|relationships|How many points will the kabaddi raider score (give a range)?|0;40;1;points;10
numeric_range|sports|How many runs will the opener score (give a range)?|0;200;1;runs;33.3
numeric_range|entertainment|How many medals will India win (give a range)?|0;150;1;medals;37.5
numeric_range|sports|How many hours of rain will Mumbai get on Sunday (give a range)?|0;24;1;hours;4
numeric_range|gaming|How many teams will enter the gaming cup (give a range)?|8;128;1;teams;30
numeric_range|sports|How many overs will the chase take (give a range)?|1;20;0.1;overs;3.2
numeric_range|career|How many app downloads (in lakh) in launch week (give a range)?|0;100;1;lakh;25
numeric_range|sports|What will the Sensex close at on Friday (in thousands) (give a range)?|60;100;0.1;thousand;6.7
numeric_range|relationships|How many runs in the last over (give a range)?|0;36;1;runs;9
numeric_range|sports|How many people (in thousands) will attend the concert (give a range)?|1;100;1;thousand;16.5
numeric_range|entertainment|How many centuries will be scored this season (give a range)?|0;20;1;centuries;5
numeric_range|sports|How many extras will be bowled in the final (give a range)?|0;40;1;extras;6.7
numeric_range|gaming|How many minutes will the film run (give a range)?|90;220;1;minutes;32.5
numeric_range|sports|How many goals in the whole derby (give a range)?|0;10;1;goals;1.7
numeric_range|career|How many players will be sold at auction (give a range)?|30;120;1;players;22.5
numeric_range|sports|How much will a litre of milk cost next month (give a range)?|40;90;1;₹;8.3
numeric_range|relationships|How many runs will the winning margin be (give a range)?|1;200;1;runs;49.8
numeric_range|sports|How many reels will use the new song this week (in lakh) (give a range)?|0;50;1;lakh;8.3
numeric_range|entertainment|How many days will the Test last (give a range)?|1;5;1;days;1
numeric_range|sports|How many aces in the tennis final (give a range)?|0;60;1;aces;10
numeric_range|gaming|How many rounds in the chess tie-break (give a range)?|1;10;1;rounds;2.3
numeric_range|sports|How many seats will the new train have (give a range)?|300;1500;10;seats;200
numeric_range|career|How many kills will the MVP have (give a range)?|0;40;1;kills;10
percentage|tech|What share of the vote will the winning team get in the fan poll?|5
percentage|gaming|What percentage of balls will be dot balls in the next ODI?|3
percentage|trending|What share of tickets will sell in the first hour?|10
percentage|career|What percentage of the stadium will be full for the final?|2
percentage|food|What share of students will pass the next board exam?|5
percentage|relationships|What percentage of reviews will be positive for the new film?|5
percentage|sports|What share of matches will the chasing side win this season?|3
percentage|entertainment|What percentage of the city will get rain tomorrow?|10
percentage|tech|What share of users will update their phone in a week?|2
percentage|gaming|What percentage of free throws will the team make?|5
percentage|trending|What share of runs will come in boundaries?|5
percentage|career|What percentage of the poll will say “chai”?|3
percentage|food|What share of shoppers will pay by UPI this Diwali?|10
percentage|relationships|What percentage of first serves will go in?|2
percentage|sports|What share of the vote will the top song get?|5
percentage|entertainment|What percentage of seats will be filled on the new train?|5
percentage|tech|What share of games will end in a draw?|3
percentage|gaming|What percentage of the battery will be left after a day?|10
percentage|trending|What share of matches will have a 50-plus stand?|2
percentage|career|What percentage of penalties will be scored?|5
percentage|food|What share of the audience will be under 25?|5
percentage|relationships|What percentage of the test match will be lost to rain?|3
percentage|sports|What share of reels will use the new filter?|10
percentage|entertainment|What percentage of passes will the team complete?|2
percentage|tech|What share of orders will be for biryani?|5
percentage|gaming|What percentage of seats will the leading party win in the mock poll?|5
percentage|trending|What share of players will finish the marathon?|3
percentage|career|What percentage of the target will the team reach in the powerplay?|10
percentage|food|What share of votes will “Yes” get in the next poll?|2
percentage|relationships|What percentage of the city’s buses will be electric by year end?|5
score|sports|What will the final score be: India vs Australia?|India;Australia;10;30
score|sports|What will the final score be: India vs England?|India;England;20;20
score|sports|What will the final score be: India vs Pakistan?|India;Pakistan;20;40
score|sports|What will the final score be: India vs South Africa?|India;South Africa;10;50
score|sports|What will the final score be: India vs New Zealand?|India;New Zealand;20;30
score|sports|What will the final score be: Mumbai vs Chennai?|Mumbai;Chennai;20;20
score|sports|What will the final score be: Bengaluru vs Kolkata?|Bengaluru;Kolkata;10;40
score|sports|What will the final score be: Delhi vs Hyderabad?|Delhi;Hyderabad;20;50
score|sports|What will the final score be: Rajasthan vs Punjab?|Rajasthan;Punjab;20;30
score|sports|What will the final score be: Gujarat vs Lucknow?|Gujarat;Lucknow;10;20
score|sports|What will the final score be: Bengal vs Kerala?|Bengal;Kerala;20;40
score|sports|What will the final score be: Goa vs Mizoram?|Goa;Mizoram;20;50
score|sports|What will the final score be: Patna Pirates vs Puneri Paltan?|Patna Pirates;Puneri Paltan;10;30
score|sports|What will the final score be: Jaipur Pink Panthers vs Bengal Warriors?|Jaipur Pink Panthers;Bengal Warriors;20;20
score|sports|What will the final score be: Team Alpha vs Team Nova?|Team Alpha;Team Nova;20;40
score|sports|What will the final score be: Red Rhinos vs Blue Hawks?|Red Rhinos;Blue Hawks;10;50
score|sports|What will the final score be: Mohun Bagan vs East Bengal?|Mohun Bagan;East Bengal;20;30
score|sports|What will the final score be: Bengaluru FC vs Mumbai City?|Bengaluru FC;Mumbai City;20;20
score|sports|What will the final score be: Kerala Blasters vs Chennaiyin?|Kerala Blasters;Chennaiyin;10;40
score|sports|What will the final score be: Odisha FC vs Jamshedpur?|Odisha FC;Jamshedpur;20;50
score|sports|What will the final score be: Sri Lanka vs Bangladesh?|Sri Lanka;Bangladesh;20;30
score|sports|What will the final score be: West Indies vs Afghanistan?|West Indies;Afghanistan;10;20
score|sports|What will the final score be: Hockey India vs Belgium?|Hockey India;Belgium;20;40
score|sports|What will the final score be: India A vs England Lions?|India A;England Lions;20;50
score|sports|What will the final score be: North Zone vs South Zone?|North Zone;South Zone;10;30
score|gaming|What will the final score be: East Zone vs West Zone?|East Zone;West Zone;20;20
score|gaming|What will the final score be: Team Phoenix vs Team Titan?|Team Phoenix;Team Titan;20;40
score|gaming|What will the final score be: Hyderabad Hawks vs Pune Panthers?|Hyderabad Hawks;Pune Panthers;10;50
score|gaming|What will the final score be: Delhi Dynamos vs Goa Gladiators?|Delhi Dynamos;Goa Gladiators;20;30
score|gaming|What will the final score be: Chess Club A vs Chess Club B?|Chess Club A;Chess Club B;20;20
date|trending|When will the monsoon reach Kerala?|120;0
date|career|When will the new metro line open?|180;3
date|food|When will the big film release on OTT?|240;7
date|relationships|When will the next phone launch event be?|300;14
date|sports|When will the first snowfall hit Shimla?|120;0
date|entertainment|When will the exam results be announced?|180;3
date|tech|When will the new season of the show drop?|240;7
date|gaming|When will petrol prices next change?|300;14
date|trending|When will the stadium renovation finish?|120;0
date|career|When will the trailer be released?|180;3
date|food|When will the next ISRO launch happen?|240;7
date|relationships|When will the transfer window’s biggest deal be signed?|300;14
date|sports|When will the new expressway open?|120;0
date|entertainment|When will the next game update arrive?|180;3
date|tech|When will the first mango shipment reach your city?|240;7
date|gaming|When will the IPL schedule be announced?|300;14
date|trending|When will the coldest day of winter be in Delhi?|120;0
date|career|When will the new airport open?|180;3
date|food|When will the band announce an India tour?|240;7
date|relationships|When will the next big sale start online?|300;14
date|sports|When will the bridge reopen?|120;0
date|entertainment|When will the series finale stream?|180;3
date|tech|When will the team announce its captain?|240;7
date|gaming|When will the first heatwave warning come?|300;14
date|trending|When will the new app version roll out?|120;0
date|career|When will the festival dates be confirmed?|180;3
date|food|When will the football league kick off?|240;7
date|relationships|When will the chess championship start?|300;14
date|sports|When will the city’s first e-bus depot open?|120;0
date|entertainment|When will the next solar eclipse be visible from India?|180;3
ranking|sports|Rank these teams by final table position|Mumbai;Chennai;Kolkata;Bengaluru
ranking|entertainment|Rank these films by opening weekend earnings|Action film;Comedy;Romance;Horror film
ranking|tech|Rank these cities by rainfall this week|Mumbai;Chennai;Kolkata;Guwahati;Kochi
ranking|gaming|Rank these batters by runs this series|Opener 1;Opener 2;Number 3;Number 4
ranking|trending|Rank these phones by sales this month|Phone A;Phone B;Phone C;Phone D
ranking|career|Rank these games by downloads this week|Battle royale;Cricket game;Racing game;Puzzle game;Strategy game
ranking|food|Rank these dishes by orders on a Sunday|Biryani;Pizza;Dosa;Burger
ranking|relationships|Rank these esports teams by tournament finish|Team Alpha;Team Nova;Team Titan;Team Phoenix
ranking|sports|Rank these songs by streams this week|Song A;Song B;Song C;Song D
ranking|entertainment|Rank these states by medal count|Haryana;Maharashtra;Karnataka;Punjab;Manipur
ranking|tech|Rank these shows by OTT viewership|Crime drama;Reality show;Sitcom;Documentary
ranking|gaming|Rank these bowlers by wickets this season|Pacer 1;Pacer 2;Spinner 1;Spinner 2
ranking|trending|Rank these cities by hottest day this summer|Delhi;Nagpur;Jaipur;Hyderabad
ranking|career|Rank these football clubs by goals|Mohun Bagan;East Bengal;Bengaluru FC;Kerala Blasters
ranking|food|Rank these apps by new users this month|Finance app;Health app;Learning app;Shopping app
ranking|relationships|Rank these kabaddi teams by points|Patna;Puneri;Jaipur;Bengal;Telugu
ranking|sports|Rank these festivals by travel bookings|Diwali;Holi;Durga Puja;Christmas
ranking|entertainment|Rank these fruits by price next month|Mango;Apple;Banana;Grapes
ranking|tech|Rank these trailers by 24-hour views|Trailer 1;Trailer 2;Trailer 3;Trailer 4
ranking|gaming|Rank these chess players by final standing|Player A;Player B;Player C;Player D;Player E;Player F
ranking|trending|Rank these car types by sales|SUV;Hatchback;Sedan;Electric car
ranking|career|Rank these metros by daily riders|Delhi;Mumbai;Bengaluru;Chennai;Kolkata
ranking|food|Rank these snacks by sales during the match|Samosa;Popcorn;Chips;Vada pav
ranking|relationships|Rank these channels by subscribers gained|Tech channel;Comedy channel;Food channel;Gaming channel
ranking|sports|Rank these hockey teams by goals scored|India;Belgium;Australia;Netherlands
ranking|entertainment|Rank these sectors by market gain this week|IT;Banking;Pharma;Auto;Energy
ranking|tech|Rank these desserts by festival sales|Ladoo;Barfi;Rasgulla;Kaju katli
ranking|gaming|Rank these gadgets by holiday sales|Earbuds;Smartwatch;Phone;Laptop
ranking|trending|Rank these new shows by ratings|Show A;Show B;Show C
ranking|career|Rank these wicketkeepers by dismissals|Keeper A;Keeper B;Keeper C;Keeper D
$demo$, E' \r\n'), E'\r?\n') with ordinality as t(l, ord)) s
  loop
    v_choice := private.prediction_is_choice(r.format);
    v_cfg := case r.format
      when 'range_choice' then jsonb_build_object('unit', r.unit)
      when 'exact_number' then jsonb_build_object('min', r.a[1]::numeric, 'max', r.a[2]::numeric, 'step', r.a[3]::numeric, 'unit', r.a[4], 'tolerance', r.a[5]::numeric)
      when 'numeric_range' then jsonb_build_object('min', r.a[1]::numeric, 'max', r.a[2]::numeric, 'step', r.a[3]::numeric, 'unit', r.a[4], 'max_width', r.a[5]::numeric)
      when 'percentage' then jsonb_build_object('tolerance', r.a[1]::numeric)
      when 'score' then jsonb_build_object('team_a', r.a[1], 'team_b', r.a[2], 'max', r.a[3]::numeric, 'outcome_share', r.a[4]::numeric)
      when 'date' then jsonb_build_object('min_date', current_date + 1, 'max_date', current_date + r.a[1]::int, 'tolerance_days', r.a[2]::numeric)
      when 'ranking' then jsonb_build_object('items', to_jsonb(r.a))
      else '{}'::jsonb end;
    v_blocks := case r.n % 4
      when 1 then '[{"type":"context","text":"DEMO context: what to know before you predict."}]'
      when 2 then '[{"type":"read_more","title":"How this is decided","text":"DEMO text. A real prediction would name the public source that decides the result here."}]'
      else '[]' end::jsonb;

    insert into public.predictions (slug, question, details, category_id, closes_at, points, status, format, config,
                                    content_blocks, image_url, confidence_enabled, reveal_crowd)
    select private.slugify('DEMO: ' || r.q), 'DEMO: ' || r.q, 'DEMO prediction for testing. It is not about a real event.', c.id,
           case when r.n <= 26 then now() + r.n * interval '1 day' else now() - interval '1 hour' end,
           (array[10, 20, 30, 50])[(r.n - 1) % 4 + 1], case when r.n = 30 then 'void' else 'open' end, r.format,
           private.clean_prediction_config(r.format, v_cfg), private.clean_blocks(v_blocks),
           case when r.n % 3 = 0 then 'https://picsum.photos/seed/kb-p-' || r.format || r.n || '/900/600' end,
           r.n % 5 <> 0, (array['after_entry', 'after_lock', 'after_result'])[(r.n - 1) % 3 + 1]
      from public.categories c where c.slug = r.cat
    returning * into strict v_pr;

    if v_choice then
      insert into public.prediction_options (prediction_id, option_text, display_order, image_url)
      select v_pr.id, o, i - 1, case when r.format = 'winner' and r.n % 5 = 1 then 'https://picsum.photos/seed/kb-p' || r.n || '-' || i || '/400/400' end
        from unnest(r.a) with ordinality as x(o, i);
    end if;

    if r.n = 30 then
      update public.predictions set resolution_note = 'DEMO: cancelled for testing.' where id = v_pr.id;
    elsif r.n = 29 then
      v_result := case r.format
        when 'custom' then (select jsonb_build_object('option_ids', jsonb_agg(o.id)) from public.prediction_options o where o.prediction_id = v_pr.id and o.display_order < 2)
        when 'exact_number' then jsonb_build_object('value', round((r.a[1]::numeric + r.a[2]::numeric) / 2))
        when 'numeric_range' then jsonb_build_object('value', round((r.a[1]::numeric + r.a[2]::numeric) / 2))
        when 'percentage' then '{"value": 42}'::jsonb
        when 'score' then '{"a": 2, "b": 1}'::jsonb
        when 'date' then jsonb_build_object('date', current_date + 5)
        when 'ranking' then jsonb_build_object('order', (select jsonb_agg(g order by g desc) from generate_series(0, cardinality(r.a) - 1) g))
        end;
      if not v_choice then
        v_result := private.prediction_value(v_pr, v_result, true);
      end if;
      update public.predictions
         set status = 'resolved', resolved_at = now(), resolved_value = v_result,
             resolved_option_id = case when v_choice and r.format <> 'custom' then
               (select o.id from public.prediction_options o where o.prediction_id = v_pr.id order by o.display_order limit 1) end,
             resolution_note = 'DEMO result for testing. Not a real outcome.'
       where id = v_pr.id;
    end if;
  end loop;
end
$do$;

-- ------------------------------------------------------ weekly challenge
do $do$
declare
  r record;
  v_ch uuid;
  v_q uuid;
begin
  insert into public.challenges (title, intro, opens_at, closes_at, status, eligibility, scoring_rules)
  values ('DEMO: Weekly quiz for testing', 'DEMO challenge for testing the quiz flow. Free to enter. No prize is offered.', now() - interval '1 hour', now() + interval '7 days', 'published',
          'DEMO: for testing only.', 'One point for each right answer.')
  returning id into v_ch;
  for r in
    select f[1] as q, string_to_array(f[2], ';') as opts, f[3]::int as correct, ord
      from (select string_to_array(l, '|') as f, ord
              from regexp_split_to_table(btrim($demo$
How many players are in a cricket team on the field?|9;10;11;12|2
Which city is called the Pink City?|Jaipur;Udaipur;Jodhpur;Bikaner|0
How many squares are on a chessboard?|36;49;64;81|2
Which planet is known as the Red Planet?|Venus;Mars;Jupiter;Mercury|1
Which sport uses a shuttlecock?|Tennis;Squash;Badminton;Table tennis|2
What is the capital of Karnataka?|Mysuru;Bengaluru;Hubballi;Mangaluru|1
How many players are on a kabaddi team on the mat?|5;6;7;8|2
Which festival is known as the festival of lights?|Holi;Diwali;Onam;Pongal|1
What does CPU stand for?|Central Processing Unit;Computer Power Unit;Core Program Unit;Central Program Utility|0
How long is a standard football match?|60 minutes;80 minutes;90 minutes;100 minutes|2
Which river flows through Kolkata?|Yamuna;Hooghly;Godavari;Narmada|1
How many overs are in a T20 innings?|10;20;40;50|1
Which instrument has 88 keys?|Guitar;Piano;Sitar;Harmonium|1
What is the national animal of India?|Lion;Elephant;Tiger;Peacock|2
Which is the largest ocean?|Atlantic;Indian;Arctic;Pacific|3
How many rings are on the Olympic flag?|4;5;6;7|1
Which gas do plants take in?|Oxygen;Nitrogen;Carbon dioxide;Helium|2
Which state is famous for Kathakali?|Kerala;Odisha;Assam;Punjab|0
What is 12 × 12?|124;144;154;164|1
Which sport is played at Wimbledon?|Golf;Cricket;Tennis;Polo|2
$demo$, E' \r\n'), E'\r?\n') with ordinality as t(l, ord)) s
  loop
    insert into public.challenge_questions (challenge_id, position, question) values (v_ch, r.ord, r.q) returning id into v_q;
    insert into public.challenge_options (question_id, option_text, display_order)
    select v_q, o, i - 1 from unnest(r.opts) with ordinality as x(o, i);
    update public.challenge_questions
       set correct_option_id = (select id from public.challenge_options where question_id = v_q and display_order = r.correct)
     where id = v_q;
  end loop;
end
$do$;
