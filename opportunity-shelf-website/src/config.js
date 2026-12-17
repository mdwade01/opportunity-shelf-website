// Things you will want to change live here.

// Working name. Swap in the real one when you pick it.
export const SITE_NAME = 'Opportunity Shelf';

// Files in public/, resolved so the site works from any folder (localhost or the hosted link).
export const asset = (path) => `${import.meta.env.BASE_URL}${path}`;
// The 3D models. A host that serves them from elsewhere can set window.OPEN_SHELF_MODELS = { room, rig }.
export const modelUrl = (name) => window.OPEN_SHELF_MODELS?.[name] ?? asset(`models/glb/${name}.glb`);

export const CATEGORIES = [
  { id: 'volunteer',   label: 'Volunteer',   plural: 'Volunteer opportunities', color: '#E2702A', blurb: 'Give your time to a local group. Good for service hours, and many ask for just a few hours a week.' },
  { id: 'internship',  label: 'Internship',  plural: 'Internships',             color: '#1F78A3', blurb: 'Work alongside people in a field you are curious about. Includes job shadowing and externships.' },
  { id: 'camp',        label: 'Camp',        plural: 'Camps',                   color: '#EDBE2B', blurb: 'Summer programs, workshops and weekend camps, academic or just for fun.' },
  { id: 'scholarship', label: 'Scholarship', plural: 'Scholarships',            color: '#3A9443', blurb: 'Money for school: merit, need-based and niche awards, plus small grants.' },
  { id: 'certificate', label: 'Certificate', plural: 'Certificates',            color: '#C3352D', blurb: 'Credentials you can earn online or nearby and list on a resume.' },
  { id: 'competition', label: 'Competition', plural: 'Competitions',            color: '#FD3DB5', blurb: 'Contests where you test your skills against other students, in coding, art, writing, music, film, science, history, business and more.' },
];

export const GRADES = ['6th grade', '7th grade', '8th grade', '9th grade', '10th grade', '11th grade', '12th grade', 'College', 'Not in school'];

export const GOALS = [
  { id: 'dream-college', label: 'Get into my dream college', followUp: 'Which college?' },
  { id: 'resume',        label: 'More experience for my resume or applications' },
  { id: 'scores',        label: 'Higher SAT/ACT scores or grades' },
];

export const RADII = [
  { value: '5', label: '5 miles' },
  { value: '10', label: '10 miles' },
  { value: '15', label: '15 miles' },
  { value: '20', label: '20 miles' },
  { value: '25', label: '25 miles' },
  { value: '50', label: '50 miles' },
  { value: '75', label: '75 miles' },
  { value: '100', label: '100 miles' },
  { value: '150', label: '150 miles' },
  { value: 'virtual', label: 'Virtual only' },
];

export const DAYS = [
  { id: 'sun', short: 'S', label: 'Sunday' },
  { id: 'mon', short: 'M', label: 'Monday' },
  { id: 'tue', short: 'T', label: 'Tuesday' },
  { id: 'wed', short: 'W', label: 'Wednesday' },
  { id: 'thu', short: 'T', label: 'Thursday' },
  { id: 'fri', short: 'F', label: 'Friday' },
  { id: 'sat', short: 'S', label: 'Saturday' },
];

// Room-space anchors measured from custom_room.obj (Roblox studs).
export const ROOM = {
  rigHome: { x: -1.5, z: -109.5 },
  floorY: 1,
  bulb: [-6.45, 10.6, -110.6],
  zones: {
    bookcase: { min: [-15, 1.2, -101.6], max: [0.3, 13, -97.9] },
    map: { min: [-12.6, 0.9, -119], max: [-9.2, 9.6, -111.5] },
    mirror: { min: [-6, 6.4, -120.3], max: [-2, 11.4, -119.6] },
  },
};

// Where the six glowing books go (shelf top y, centre x), matching the annotated sketch.
// The bookcase faces the room, so screen-left is +x: the left unit spans x -4.6..0, the middle -9.6..-5.
export const BOOK_SLOTS = {
  scholarship: { x: -1.7, shelfY: 6.6 },  // left unit, middle shelf, beside the plant
  certificate: { x: -3.2, shelfY: 4.3 },  // left unit, bottom shelf
  internship:  { x: -6.5, shelfY: 8.9 },  // middle unit, top shelf
  volunteer:   { x: -8.5, shelfY: 6.6 },  // middle unit, middle shelf
  camp:        { x: -6.2, shelfY: 4.3 },  // middle unit, bottom shelf
  competition: { x: -8.6, shelfY: 8.9 },  // middle unit, top shelf, right of Internship
};
