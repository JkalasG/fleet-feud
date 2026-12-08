// Lista inicial de encuestas del creador (borrador, editable). Solo temas ligeros: nada de política,
// religión ni temas delicados. Sin dependencias.

export type Poll = {
  id: string;
  question: string;
  optionA: string;
  optionB: string;
  emojiA: string;
  emojiB: string;
  /** Usuario de Reddit que propuso la pregunta, si vino de la comunidad. */
  suggestedBy?: string;
};

export const POLLS: readonly Poll[] = [
  { id: 'pineapple', question: 'Pineapple on pizza?', optionA: 'Pineapple', optionB: 'No Pineapple', emojiA: '🍍', emojiB: '🚫' },
  { id: 'cats-dogs', question: 'Cats or dogs?', optionA: 'Cats', optionB: 'Dogs', emojiA: '🐱', emojiB: '🐶' },
  { id: 'cereal-soup', question: 'Is cereal a soup?', optionA: 'Soup', optionB: 'Not Soup', emojiA: '🥣', emojiB: '🥄' },
  { id: 'hotdog-sandwich', question: 'Is a hot dog a sandwich?', optionA: 'Sandwich', optionB: 'Not Sandwich', emojiA: '🥪', emojiB: '🌭' },
  { id: 'milk-first', question: 'Milk or cereal first?', optionA: 'Milk First', optionB: 'Cereal First', emojiA: '🥛', emojiB: '🥣' },
  { id: 'morning-night', question: 'Morning person or night owl?', optionA: 'Morning', optionB: 'Night', emojiA: '🌅', emojiB: '🦉' },
  { id: 'tabs-spaces', question: 'Tabs or spaces?', optionA: 'Tabs', optionB: 'Spaces', emojiA: '📑', emojiB: '🌌' },
  { id: 'mountains-beach', question: 'Mountains or beach?', optionA: 'Mountains', optionB: 'Beach', emojiA: '⛰️', emojiB: '🏖️' },
  { id: 'coffee-tea', question: 'Coffee or tea?', optionA: 'Coffee', optionB: 'Tea', emojiA: '☕', emojiB: '🍵' },
  { id: 'toilet-paper', question: 'Toilet paper: over or under?', optionA: 'Over', optionB: 'Under', emojiA: '⬆️', emojiB: '⬇️' },
  { id: 'sweet-salty', question: 'Sweet or salty snacks?', optionA: 'Sweet', optionB: 'Salty', emojiA: '🍬', emojiB: '🥨' },
  { id: 'summer-winter', question: 'Summer or winter?', optionA: 'Summer', optionB: 'Winter', emojiA: '☀️', emojiB: '❄️' },
  { id: 'ketchup-fridge', question: 'Ketchup in the fridge?', optionA: 'Fridge', optionB: 'Pantry', emojiA: '🧊', emojiB: '🍅' },
  { id: 'gif-pronounce', question: 'GIF: hard G or soft G?', optionA: 'Hard G', optionB: 'Soft G', emojiA: '🦍', emojiB: '🦒' },
  { id: 'pancakes-waffles', question: 'Pancakes or waffles?', optionA: 'Pancakes', optionB: 'Waffles', emojiA: '🥞', emojiB: '🧇' },
  { id: 'books-movies', question: 'The book or the movie?', optionA: 'Book', optionB: 'Movie', emojiA: '📖', emojiB: '🎬' },
  { id: 'shower-bath', question: 'Shower or bath?', optionA: 'Shower', optionB: 'Bath', emojiA: '🚿', emojiB: '🛁' },
  { id: 'dark-light', question: 'Dark mode or light mode?', optionA: 'Dark Mode', optionB: 'Light Mode', emojiA: '🌙', emojiB: '💡' },
  { id: 'chocolate-vanilla', question: 'Chocolate or vanilla?', optionA: 'Chocolate', optionB: 'Vanilla', emojiA: '🍫', emojiB: '🍦' },
  { id: 'pirates-ninjas', question: 'Pirates or ninjas?', optionA: 'Pirates', optionB: 'Ninjas', emojiA: '🏴‍☠️', emojiB: '🗡️' },
  { id: 'crunchy-smooth', question: 'Crunchy or smooth peanut butter?', optionA: 'Crunchy', optionB: 'Smooth', emojiA: '🥜', emojiB: '🧈' },
  { id: 'invisible-fly', question: 'Invisibility or flight?', optionA: 'Invisibility', optionB: 'Flight', emojiA: '👻', emojiB: '🕊️' },
  { id: 'socks-bed', question: 'Socks in bed?', optionA: 'Socks On', optionB: 'Socks Off', emojiA: '🧦', emojiB: '🦶' },
  { id: 'past-future', question: 'Visit the past or the future?', optionA: 'Past', optionB: 'Future', emojiA: '🏛️', emojiB: '🚀' },
  { id: 'fries-dip', question: 'Fries: ketchup or mayo?', optionA: 'Ketchup', optionB: 'Mayo', emojiA: '🍅', emojiB: '🥚' },
  { id: 'window-aisle', question: 'Window seat or aisle seat?', optionA: 'Window', optionB: 'Aisle', emojiA: '🌤️', emojiB: '🚶' },
  { id: 'dragons-unicorns', question: 'Dragons or unicorns?', optionA: 'Dragons', optionB: 'Unicorns', emojiA: '🐉', emojiB: '🦄' },
  { id: 'call-text', question: 'Phone call or text message?', optionA: 'Call', optionB: 'Text', emojiA: '📞', emojiB: '💬' },
  { id: 'crust', question: 'Pizza crust: eat it or leave it?', optionA: 'Eat It', optionB: 'Leave It', emojiA: '🍕', emojiB: '🍽️' },
  { id: 'ocean-space', question: 'Explore the ocean or space?', optionA: 'Ocean', optionB: 'Space', emojiA: '🌊', emojiB: '🪐' },
  { id: 'snooze', question: 'The alarm rings. Snooze?', optionA: 'Snooze', optionB: 'Get Up', emojiA: '😴', emojiB: '⏰' },
  { id: 'robots-aliens', question: 'Robots or aliens?', optionA: 'Robots', optionB: 'Aliens', emojiA: '🤖', emojiB: '👽' },
  { id: 'toast-cut', question: 'Cut toast: triangles or squares?', optionA: 'Triangles', optionB: 'Squares', emojiA: '🔺', emojiB: '🟥' },
  { id: 'city-country', question: 'City life or country life?', optionA: 'City', optionB: 'Country', emojiA: '🏙️', emojiB: '🌾' },
  { id: 'spoilers', question: 'Spoilers: bring them or avoid them?', optionA: 'Spoil Me', optionB: 'No Spoilers', emojiA: '👀', emojiB: '🙈' },
  { id: 'rain-snow', question: 'Rainy day or snowy day?', optionA: 'Rain', optionB: 'Snow', emojiA: '🌧️', emojiB: '⛄' },
  { id: 'burger-taco', question: 'Burgers or tacos?', optionA: 'Burgers', optionB: 'Tacos', emojiA: '🍔', emojiB: '🌮' },
  { id: 'wizard-knight', question: 'Wizard or knight?', optionA: 'Wizard', optionB: 'Knight', emojiA: '🧙', emojiB: '🛡️' },
  { id: 'ice-cream-cone', question: 'Ice cream: cone or cup?', optionA: 'Cone', optionB: 'Cup', emojiA: '🍦', emojiB: '🍨' },
  { id: 'subtitles', question: 'Subtitles on or off?', optionA: 'Subtitles On', optionB: 'Subtitles Off', emojiA: '🔤', emojiB: '🔇' },
  { id: 'fight-duck', question: 'One horse-sized duck or 100 duck-sized horses?', optionA: 'Giant Duck', optionB: 'Tiny Horses', emojiA: '🦆', emojiB: '🐴' },
  { id: 'sunrise-sunset', question: 'Sunrise or sunset?', optionA: 'Sunrise', optionB: 'Sunset', emojiA: '🌄', emojiB: '🌇' },
  { id: 'pen-pencil', question: 'Pen or pencil?', optionA: 'Pen', optionB: 'Pencil', emojiA: '🖊️', emojiB: '✏️' },
  { id: 'zombie-vampire', question: 'Zombies or vampires?', optionA: 'Zombies', optionB: 'Vampires', emojiA: '🧟', emojiB: '🧛' },
  { id: 'avocado', question: 'Avocado: yes or no?', optionA: 'Avocado Yes', optionB: 'Avocado No', emojiA: '🥑', emojiB: '🚫' },
  { id: 'stairs-elevator', question: 'Stairs or elevator?', optionA: 'Stairs', optionB: 'Elevator', emojiA: '👟', emojiB: '🔼' },
  { id: 'sing-dance', question: 'Sing in the shower or dance in the kitchen?', optionA: 'Singers', optionB: 'Dancers', emojiA: '🎤', emojiB: '💃' },
  { id: 'early-late', question: 'Arrive early or fashionably late?', optionA: 'Early', optionB: 'Late', emojiA: '🐓', emojiB: '🐢' },
  { id: 'popcorn', question: 'Popcorn: butter or caramel?', optionA: 'Butter', optionB: 'Caramel', emojiA: '🍿', emojiB: '🍮' },
  { id: 'penguins-otters', question: 'Penguins or otters?', optionA: 'Penguins', optionB: 'Otters', emojiA: '🐧', emojiB: '🦦' },
  { id: 'teleport-time', question: 'Teleport or pause time?', optionA: 'Teleport', optionB: 'Pause Time', emojiA: '✨', emojiB: '⏸️' },
  { id: 'soup-salad', question: 'Soup or salad?', optionA: 'Soup', optionB: 'Salad', emojiA: '🍲', emojiB: '🥗' },
  { id: 'camping-hotel', question: 'Camping or hotel?', optionA: 'Camping', optionB: 'Hotel', emojiA: '🏕️', emojiB: '🏨' },
  { id: 'puzzle-board', question: 'Puzzles or board games?', optionA: 'Puzzles', optionB: 'Board Games', emojiA: '🧩', emojiB: '🎲' },
  { id: 'mint-choc', question: 'Mint chocolate: treat or toothpaste?', optionA: 'Treat', optionB: 'Toothpaste', emojiA: '🌿', emojiB: '🦷' },
  { id: 'map-wander', question: 'Follow the map or just wander?', optionA: 'Map', optionB: 'Wander', emojiA: '🗺️', emojiB: '🧭' },
  { id: 'donut-cake', question: 'Donuts or cake?', optionA: 'Donuts', optionB: 'Cake', emojiA: '🍩', emojiB: '🍰' },
  { id: 'inbox-zero', question: 'Unread notifications: clear them or ignore them?', optionA: 'Clear Them', optionB: 'Ignore Them', emojiA: '🧹', emojiB: '📬' },
  { id: 'sushi-ramen', question: 'Sushi or ramen?', optionA: 'Sushi', optionB: 'Ramen', emojiA: '🍣', emojiB: '🍜' },
  { id: 'kraken-whale', question: 'Meet a kraken or a giant whale?', optionA: 'Kraken', optionB: 'Whale', emojiA: '🐙', emojiB: '🐋' },
  { id: 'lemonade-tea', question: 'Lemonade or iced tea?', optionA: 'Lemonade', optionB: 'Iced Tea', emojiA: '🍋', emojiB: '🍹' },
  { id: 'apple-banana', question: 'Apples or bananas?', optionA: 'Apples', optionB: 'Bananas', emojiA: '🍎', emojiB: '🍌' },
  { id: 'pasta-rice', question: 'Pasta or rice?', optionA: 'Pasta', optionB: 'Rice', emojiA: '🍝', emojiB: '🍚' },
  { id: 'cookies', question: 'Cookies: soft or crunchy?', optionA: 'Soft', optionB: 'Crunchy', emojiA: '🍪', emojiB: '🥠' },
  { id: 'breakfast-dinner', question: 'Breakfast for dinner?', optionA: 'Yes Please', optionB: 'No Way', emojiA: '🍳', emojiB: '🙅' },
  { id: 'spicy-mild', question: 'Spicy or mild?', optionA: 'Spicy', optionB: 'Mild', emojiA: '🌶️', emojiB: '🥛' },
  { id: 'extra-cheese', question: 'Extra cheese on everything?', optionA: 'Always Cheese', optionB: 'Cheese Limits', emojiA: '🧀', emojiB: '✋' },
  { id: 'guitar-drums', question: 'Guitar or drums?', optionA: 'Guitar', optionB: 'Drums', emojiA: '🎸', emojiB: '🥁' },
  { id: 'paint-sculpt', question: 'Painting or sculpture?', optionA: 'Painting', optionB: 'Sculpture', emojiA: '🎨', emojiB: '🗿' },
  { id: 'vinyl-streaming', question: 'Vinyl or streaming?', optionA: 'Vinyl', optionB: 'Streaming', emojiA: '💿', emojiB: '📱' },
  { id: 'comedy-horror', question: 'Comedy night or horror night?', optionA: 'Comedy', optionB: 'Horror', emojiA: '😂', emojiB: '😱' },
  { id: 'scifi-fantasy', question: 'Sci-fi or fantasy?', optionA: 'Sci-Fi', optionB: 'Fantasy', emojiA: '🛸', emojiB: '🏰' },
  { id: 'hero-villain', question: 'Play the hero or the villain?', optionA: 'Hero', optionB: 'Villain', emojiA: '🦸', emojiB: '🦹' },
  { id: 'console-pc', question: 'Console or PC?', optionA: 'Console', optionB: 'PC', emojiA: '🎮', emojiB: '🖥️' },
  { id: 'invert-y', question: 'Invert the Y axis?', optionA: 'Inverted', optionB: 'Normal', emojiA: '🙃', emojiB: '🙂' },
  { id: 'explore-rush', question: 'Explore every corner or rush the story?', optionA: 'Explorers', optionB: 'Rushers', emojiA: '🔍', emojiB: '🏃' },
  { id: 'headphones-speakers', question: 'Headphones or speakers?', optionA: 'Headphones', optionB: 'Speakers', emojiA: '🎧', emojiB: '🔊' },
  { id: 'sneakers-boots', question: 'Sneakers or boots?', optionA: 'Sneakers', optionB: 'Boots', emojiA: '👟', emojiB: '🥾' },
  { id: 'hoodie-sweater', question: 'Hoodie or sweater?', optionA: 'Hoodie', optionB: 'Sweater', emojiA: '🧥', emojiB: '🧶' },
  { id: 'shades-cap', question: 'Sunglasses or a cap?', optionA: 'Sunglasses', optionB: 'Cap', emojiA: '🕶️', emojiB: '🧢' },
  { id: 'bike-skate', question: 'Bike or skateboard?', optionA: 'Bike', optionB: 'Skateboard', emojiA: '🚲', emojiB: '🛹' },
  { id: 'train-plane', question: 'Travel by train or by plane?', optionA: 'Train', optionB: 'Plane', emojiA: '🚆', emojiB: '✈️' },
  { id: 'driver-passenger', question: 'Road trip: driver or passenger?', optionA: 'Driver', optionB: 'Passenger', emojiA: '🚗', emojiB: '🎶' },
  { id: 'forest-desert', question: 'Forest or desert?', optionA: 'Forest', optionB: 'Desert', emojiA: '🌲', emojiB: '🏜️' },
  { id: 'stars-clouds', question: 'Stargazing or cloud watching?', optionA: 'Stars', optionB: 'Clouds', emojiA: '🌟', emojiB: '☁️' },
  { id: 'spring-autumn', question: 'Spring or autumn?', optionA: 'Spring', optionB: 'Autumn', emojiA: '🌸', emojiB: '🍂' },
  { id: 'lions-sharks', question: 'Lions or sharks?', optionA: 'Lions', optionB: 'Sharks', emojiA: '🦁', emojiB: '🦈' },
  { id: 'owls-foxes', question: 'Owls or foxes?', optionA: 'Owls', optionB: 'Foxes', emojiA: '🦉', emojiB: '🦊' },
  { id: 'frogs-turtles', question: 'Frogs or turtles?', optionA: 'Frogs', optionB: 'Turtles', emojiA: '🐸', emojiB: '🐢' },
  { id: 'dinos-elephants', question: 'Ride a dinosaur or an elephant?', optionA: 'Dinosaur', optionB: 'Elephant', emojiA: '🦖', emojiB: '🐘' },
  { id: 'mermaids-fairies', question: 'Mermaids or fairies?', optionA: 'Mermaids', optionB: 'Fairies', emojiA: '🧜', emojiB: '🧚' },
  { id: 'ghosts-real', question: 'Are ghosts real?', optionA: 'Believers', optionB: 'Skeptics', emojiA: '👻', emojiB: '🔬' },
  { id: 'money-time', question: 'Unlimited money or unlimited time?', optionA: 'Money', optionB: 'Time', emojiA: '💰', emojiB: '⏳' },
  { id: 'minds-animals', question: 'Read minds or talk to animals?', optionA: 'Read Minds', optionB: 'Talk to Animals', emojiA: '🧠', emojiB: '🐾' },
  { id: 'strength-speed', question: 'Super strength or super speed?', optionA: 'Strength', optionB: 'Speed', emojiA: '💪', emojiB: '⚡' },
  { id: 'plan-improvise', question: 'Plan it all or improvise?', optionA: 'Planners', optionB: 'Improvisers', emojiA: '📋', emojiB: '🎭' },
  { id: 'tidy-chaos', question: 'Tidy desk or creative chaos?', optionA: 'Tidy', optionB: 'Chaos', emojiA: '🧼', emojiB: '🌪️' },
  { id: 'online-store', question: 'Shop online or in person?', optionA: 'Online', optionB: 'In Person', emojiA: '🛒', emojiB: '🏬' },
  { id: 'handwritten-typed', question: 'Handwritten or typed notes?', optionA: 'Handwritten', optionB: 'Typed', emojiA: '✍️', emojiB: '⌨️' },
  { id: 'give-receive', question: 'Giving gifts or getting gifts?', optionA: 'Giving', optionB: 'Getting', emojiA: '🎁', emojiB: '🙌' },
];

/** Número de días desde 1970-01-01 para una fecha 'YYYY-MM-DD' (UTC). */
export const dayNumber = (day: string): number =>
  Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);

/** Encuesta de la lista del creador que toca en un día: rota por la lista sin repetir seguidas. */
export const pollForDay = (day: string, polls: readonly Poll[] = POLLS): Poll => {
  const index = ((dayNumber(day) % polls.length) + polls.length) % polls.length;
  return polls[index] as Poll;
};

export const pollById = (id: string): Poll | undefined =>
  POLLS.find((poll) => poll.id === id);
