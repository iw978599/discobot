// The manual: everything Help says, as data. `HelpModal` draws it, its headings are Help's contents, and the
// search looks through it an entry at a time (helpSearch.ts). `**words**` are drawn bold: use them for the name
// of a control, exactly as it is on the screen. A feature that is added or changed is written here with it.

export interface ManualEntry {
  title: string;
  text: string;
  // What to do, in order, for an entry that is a how-to.
  steps?: string[];
}
export interface ManualSection {
  id: string;
  title: string;
  entries: ManualEntry[];
}

export const MANUAL: ManualSection[] = [
  {
    id: 'help-start', title: 'Quick start', entries: [
      { title: 'Where it runs', text: 'Everything runs in your browser. No account or server is needed, and it works offline after the first visit.' },
      { title: 'Make a first beat', text: 'On an empty project, **Hear a song** opens a finished one to take apart and **Start from a beat** lays down a pattern. To begin from nothing:', steps: [
        'Click cells in the drum grid to add hits.',
        'Click a synth lane\'s name to open its editor.',
        'Select a step in the lane\'s row, then play a key to put a note on it.',
        'Press **Play All**, or the Space bar, to hear it. Press it again to stop.',
      ] },
      { title: 'How it is laid out', text: 'Top to bottom: the top row, the scenes and the song, the synth lanes, the drums, the mixer and the shared effects. Steps line up from lane to lane. The small **?** on each unit opens this manual at the part about it.' },
      { title: 'Three words to know', text: 'A **step** is one cell of a row, usually a sixteenth note. A **scene** is a pattern for everything at once: every lane and the drums. A **song** is scenes played in order.' },
    ],
  },
  {
    id: 'help-how', title: 'How do I…', entries: [
      { title: 'Slow down or speed up during a scene', text: 'The change is even, from the scene\'s first step to its last.', steps: [
        'Open the scene, and find **Tempo** and **To** beside **Time** in the Scenes and Song unit.',
        'Type the speed it starts at in **Tempo**, or leave that empty to start at the song\'s.',
        'Type the speed to reach in **To**: lower to slow down, higher to speed up.',
        'For a slower ending, make the last scene of the song a copy with a lower **To**. Empty **To** to keep one speed again.',
      ] },
      { title: 'Turn patterns into a song', text: '', steps: [
        'Press **+ Copy** in the Scenes row for a new scene like the open one, and change it.',
        'Open each scene in the order you want to hear it, and press **+ Add** to put it at the end of the song.',
        'Set how many times each block repeats with − and +.',
        'Switch **Scene** to **Song**, and press **Play All**.',
      ] },
      { title: 'Make a sound change over time', text: 'For one scene, use the automation row under a lane\'s steps, the drum grid or the effects. For a change across the whole song, use **Add Automation** in the song\'s Timeline.' },
      { title: 'Use a different instrument in one scene', text: '', steps: [
        'Open the scene, then the lane\'s **Sound** level.',
        'Turn on **This scene** beside the model.',
        'Load a preset or turn any knob. Only this scene hears it.',
      ] },
      { title: 'Play a chord', text: 'In the lane\'s piano roll, click several notes in one column, or choose a **Chord** shape and click its lowest note. If only one note sounds, the lane\'s voice mode is Mono: set it to Poly on the Osc page.' },
      { title: 'Make parts drift against each other', text: 'Type a number of steps in a lane\'s **Loop** field. A lane that loops after 12 steps comes back in line with bars of 16 every three bars, so give the scene three bars or more.' },
      { title: 'Make the bass pump with the kick', text: 'Turn up **Duck** on the lane\'s Sends page. The lane dips each time the kick plays.' },
      { title: 'Make it less mechanical', text: 'Turn on **Swing**, give hits different velocities, set a **chance** under 100% on a few of them, and turn up the drums\' **Human** knob under More.' },
      { title: 'Record what I play', text: '', steps: [
        'Open the lane, and turn on **Rec** in its keyboard panel.',
        'Turn on **Click**, and **Count** for a bar to get ready in.',
        'Press **Play All** and play. Each note is written where you played it.',
      ] },
      { title: 'Save my work as a file', text: '**Export** makes audio or MIDI to listen to or use elsewhere. **Project → Export Project** saves the project itself, to keep as a backup or open on another device.' },
      { title: 'Send a song to someone', text: 'Choose **Project → Share Link**. The long link has the whole song inside it and needs no account. Signed in, you can also publish the song and get a short link.' },
      { title: 'Get back something I lost', text: '**Undo** steps back through your edits. For anything older, **Project → Version History** has earlier versions of the project, kept for you in this browser.' },
    ],
  },
  {
    id: 'help-top', title: 'Top row', entries: [
      { title: 'BPM', text: 'Click the display to type a tempo (20–400), or tap it in with **Tap**. A scene can have a tempo of its own, set in the Scenes and Song unit.' },
      { title: 'Click and Count', text: '**Click** is a metronome, a tick on every beat while playing. **Count** plays a bar of ticks before anything starts; the menu beside it makes that two or four bars, and the Click level knob sets how loud the ticks are. Both are kept in this browser, and neither is in an export.' },
      { title: 'Volume', text: 'How loud this browser plays. It is not saved with the project, shared or exported.' },
      { title: 'Undo and Redo', text: 'They step back and forth through note, sound, drum, tempo, scene and effects edits in the order you made them.' },
      { title: 'On a phone', text: 'The top row is one line: the tempo, Play, and Undo and Redo where they fit. The button with three lines at its end opens the rest. On the bar along the bottom, a tap shows a unit; a lane\'s lamp, and the drums\', lights as it plays. Hold a lane\'s switch or the drums\' to mute it without going to it: its name is then struck through.' },
    ],
  },
  {
    id: 'help-scenes', title: 'Scenes and song', entries: [
      { title: 'Scenes', text: 'A scene holds the notes of every lane and the drum grid, with its own mutes, automation, time signature and tempo. **+ Copy** adds one that starts the same as the open scene; **+ Empty** adds a blank one. Drag a scene along the row to move it, or press Alt and an arrow key on it; on a touch screen, hold it first. Sounds and effects settings are shared by every scene, unless a lane is given a sound of its own in one.' },
      { title: 'Name and colour', text: 'The open scene can be renamed and given a colour, which its blocks in the song share.' },
      { title: 'Time', text: 'The open scene\'s time signature: 4/4, 3/4, 6/8, 5/4, 7/8 or 12/8. It sets how many steps a bar has on every lane and the drums (sixteen in 4/4, twelve in 3/4 and 6/8, twenty in 5/4, fourteen in 7/8, twenty-four in 12/8) and where the beats are marked and clicked. A shorter bar cuts off the steps at its end and a longer one adds empty steps; Undo puts back what was cut.' },
      { title: 'Tempo and To', text: '**Tempo** is the open scene\'s own speed; empty, it plays at the song\'s. **To** is the speed it reaches by its last step, moving there evenly: lower to slow down, higher to speed up. Empty, it keeps one speed. The next scene starts at its own tempo again, and a scene on repeat starts over each time. Both are in exports.' },
      { title: 'Song', text: '**+ Add** puts the open scene at the end of the song. Each block has − and + for how many times it repeats, arrows to move it, and ✕ to remove it. A block can also be dragged to another place. The switch beside it shows the song as **Blocks**, as a **Playlist** with times, or along a **Timeline**.' },
      { title: 'Scene or Song', text: 'In **Scene**, Play loops the open scene. In **Song**, Play runs the song from the block you last clicked and the rack follows it; click a block (or a row of the playlist) while it plays to jump there. Turn on Loop to start again at the end.' },
      { title: 'Audio tracks', text: 'The Timeline has tracks of recordings under the song. **Add Recording** puts a sound file on the chosen track at the bar named beside it, or makes a track for it. Drag a clip along to move it, snapped to a beat (with Alt, a step), up or down to another track, or by an end to trim it; with the keyboard, the arrow keys move it and Delete takes it out. A clip\'s level, trim and fades are under the timeline once it is chosen. Clips play in Song mode and are in a Song WAV, not in a scene on its own. Their recordings stay in this browser and travel only in a saved project file.' },
      { title: 'Automation along the song', text: '**Add Automation** under the tracks lays a knob\'s line along the song: pick a synth\'s knob or an effect\'s, click its row to add a point, drag a point to move it, and double-click it or press Delete to take it out. With the keyboard, Left and Right move a point a sixteenth, Up and Down change its value. It plays in Song mode only, in place of that knob\'s own setting and the scenes\' automation of it, which are left as they are.' },
      { title: 'Record Session', text: 'It records everything this browser hears, everyone\'s notes included, until it is pressed again, and puts the take on a new track called Session: where the song was, if it was playing in Song mode, otherwise at the start. Your own volume is in it. Once it has stopped, **Download Session WAV** saves the take as a WAV file, and **Download Session MP3** as a high-quality MP3 (320 kb/s), which takes a moment for a long take. MP3s are made by LAME (lamejs), free software under the GNU LGPL version 3, from lame.sourceforge.net.' },
    ],
  },
  {
    id: 'help-lanes', title: 'Synth lanes', entries: [
      { title: 'Lanes', text: 'A project starts with three synth lanes; **Add Lane**, after the third, adds a fourth and a fifth. Type a name in the field on a lane\'s top line to call it something other than Synth 1; clear it to give the number back.' },
      { title: 'Moving a lane', text: 'Press Alt and the up or down arrow on a lane\'s name to move it up or down the rack, or drag its strip in the mixer by its name. It keeps its number, its MIDI channel and its sound.' },
      { title: 'Lane knobs', text: 'The four you reach for most, plus Level. Choosing a synth model swaps them for that model\'s own four.' },
      { title: 'Two levels: Notes and Sound', text: '**Notes** is what the lane plays. **Sound** is what it sounds like: the model, the presets, and a page each for Osc, Filter, Amp, LFO, Arp, Inserts and Sends. At the top of Sound is a picture of the lane as it plays, a **Wave** or a **Spectrum**.' },
      { title: 'Presets', text: 'Save, load and delete sounds without touching the notes. A preset can be saved as a file, and a file from Discobot or a synth it knows how to translate can be loaded.' },
      { title: 'Engines', text: 'On the Osc page: **Analog** is oscillators, **FM** is four operators, **Sample** plays a recording up and down the keyboard, and **Vocoder** sings words you type.' },
      { title: 'Vocoder', text: 'Choose **Vocoder** as the Osc page\'s Engine, type some English words and press **Speak**, then play: the lane\'s oscillators say them on your notes, chords too. **Each Note** says all the words, the next word, or lets the words carry on under the notes. A saw with some unison and an open filter is clearest. The voice is eSpeak NG (GPL-3.0), fetched the first time you use it and run in this browser, so nothing you type is sent anywhere. The words are kept as a sample: they are in project files and exports, but not in sync or links.' },
      { title: 'Poly, Mono and Glide', text: 'Poly plays chords. Mono plays one note at a time. Glide slides from one note\'s pitch to the next.' },
      { title: 'Filter and LFOs', text: 'The filter has a 12 dB and a steeper 24 dB slope, with an envelope of its own. Two LFOs can move the pitch, the filter and more, in time with the tempo if you like, and the routes on the LFO page let velocity, the mod wheel and others move a knob.' },
      { title: 'Thicker', text: 'Unison (Osc page) stacks detuned copies of each note. A second layer plays every note twice, tuned and filtered differently.' },
      { title: 'Arpeggiator', text: 'With **Arp** on, a held chord is played one note after another, for as long as it is down. **Hold** on the Arp page (or a sustain pedal) keeps it going after the keys come up, until you play the next chord.' },
      { title: 'Inserts', text: 'Effects that belong to one lane and that no other lane hears: drive, a tone control (dark to the left, thin to the right), a chorus and a delay, in that order, before the lane\'s level reaches the mixer. They start at nothing. The chorus and the delay can follow the tempo.' },
      { title: 'Sends', text: 'How much of the lane goes to each shared effect. **Duck**, on the same page, dips the lane on every bass drum hit.' },
      { title: 'Another instrument in one scene', text: 'Turn on **This scene** beside the model and the open scene keeps a sound of its own for that lane: the whole of it, its level, pan and sends too. The other scenes keep the lane\'s sound. A dot in the scene\'s colour shows it. Turn it off to give the scene the lane\'s sound back.' },
      { title: 'Recorded instruments', text: 'With the engine set to Sample, the Sample menu\'s Built in group has two grand pianos, a pipe organ, a tenor sax, three FM keyboards and a 1983 transistor organ (Caveman Organ). Each is fetched the first time it is used, so the first note can take a moment; offline, before one has been fetched, the lane plays its oscillator instead.' },
      { title: 'Your own instrument', text: 'The same menu takes **several recordings** of one instrument, each file a different note. The note each one is comes from its file\'s name (Piano C4.wav is C4) and can be changed before anything is kept; every note then plays the recording nearest it. A SoundFont file gives the same from one file.' },
    ],
  },
  {
    id: 'help-notes', title: 'Notes and patterns', entries: [
      { title: 'Piano roll', text: 'Click a cell to put a note in or take it out, and drag a note\'s right edge to lengthen it. With Alt held, a note goes in half a step late.' },
      { title: 'A step\'s controls', text: 'Under the open lane: **velocity** (how hard), **slide** (hold into the next step), **chance** (how often it plays), **repeats** (hits packed into the step), **timing** (how late it starts), **strum** (a chord\'s notes one after another) and **note length**.' },
      { title: 'Chords', text: 'Choose a **Chord** shape and an **Inversion**, then click: the note you click is the root and the rest comes with it. Each note can still be taken out by itself.' },
      { title: 'Bars and finer steps', text: 'Each lane\'s Notes level has a **Bars** menu (1, 2, 4 or 8), and can have twice as many steps in a bar. A longer pattern is shown a bar at a time; pick the bar with the numbered buttons, or turn on **Follow** to watch the one that is playing. Lanes of different lengths go round against each other.' },
      { title: 'Loop', text: 'Starts the lane again after that many steps, even part way through a bar. Empty plays all its steps. It is kept with the scene.' },
      { title: 'Copy bar and Copy to', text: '**Copy bar** repeats one bar of a pattern in another. **Copy to** puts this lane\'s part, or the drums\', in another scene once.' },
      { title: 'Share a part between scenes', text: '**Share** keeps a lane\'s part the same in the scenes you pick: an edit in one is made in all of them. The button then says how many share it. **Stop sharing** leaves this scene a copy of its own.' },
      { title: 'Transpose', text: 'Moves every note of the pattern a semitone or an octave up or down.' },
      { title: 'Randomize', text: 'Replaces the pattern\'s notes with a new line in the key and scale chosen beside it. Undo brings back what was there.' },
      { title: 'Lock to a scale', text: '**Lock**, beside the key and scale, keeps every lane in them: a key you play sounds as the nearest note of the scale, the piano roll takes only its notes, and the Chord menu offers chords in it. It is this browser\'s, not the project\'s.' },
      { title: 'Swing', text: 'The Swing button beside Bars swings that lane by the drums\' Swing knob, so the bass and the beat share one groove.' },
      { title: 'Recording', text: 'With **Rec** on in a lane\'s keyboard panel, a key played while the music runs is written where it was played, and lasts as long as it was held, to the nearest step. Quantize sets how firmly a note is moved onto its step. Keys held together, or overlapping, are one Undo.' },
    ],
  },
  {
    id: 'help-automation', title: 'Automation', entries: [
      { title: 'What it is', text: 'A knob that moves by itself as the music plays. Lanes, drums and the shared effects each have a row for it under their steps or knobs. A knob that is automated has a small lamp at its shoulder and follows along while the song plays.' },
      { title: 'Drawing it', text: 'Choose the knob from the row\'s menu (up to eight per lane), then draw across the bars with the pointer or a finger, or use the arrow keys on a bar (Delete empties a step). A step with no bar plays the knob as it is set. **Erase** rubs out what you draw across, and **Clear** takes that knob\'s automation away.' },
      { title: 'Ramp', text: 'Off, each value is held until the next step. On, it glides to the next step in the bar that has one.' },
      { title: 'Auto', text: 'With **Auto** on, turning a knob while the music plays writes its movement in, step by step, and leaves the knob\'s own setting alone. Stop ends the pass, and one Undo takes the whole pass back.' },
      { title: 'On the drums', text: 'The row under the grid is about the drum you have selected: its level, tone, second knob, tune, pan, or its share of the delay and the reverb. Each hit takes the value of its step.' },
      { title: 'On the effects', text: 'The row under the effects moves the mix of the Delay, Reverb, Phaser and Chorus, the delay\'s feedback, the drive\'s tone, the EQ, the returns and the two aux levels.' },
      { title: 'Where it is kept', text: 'With the scene, like the notes, and it is in audio exports and shared songs. A MIDI file carries only a drum\'s automated level. For a line across the whole song, see Automation along the song under Scenes and song.' },
    ],
  },
  {
    id: 'help-drums', title: 'Drums', entries: [
      { title: 'The grid', text: 'Click a cell to add or remove a hit. The strip under the grid edits the drum and the step you last touched. Shift+click a hit to select it without removing it.' },
      { title: 'Step details', text: 'Each hit has a velocity, a chance of playing, and a repeat count that packs 2 to 4 hits into the step.' },
      { title: 'More rows', text: '**+ Row** adds a row for another sound, up to eight more: a recording of percussion or a cymbal, or a sample of yours. A row can be taken out again, and Undo brings it back.' },
      { title: 'Pattern tools', text: 'Fill puts in a random pattern for the selected drum, Shift moves the pattern along, Reverse turns it round, and Repeat Half copies its first half over its second. **Spread** puts so many hits along the bar as evenly as it allows (a Euclidean rhythm: 3 in 8 is the tresillo).' },
      { title: 'Swing templates', text: 'The menu beside the Swing knob sets the swing as drum machines count it, from 54% to 75%, and Triplet. **16ths** swing every second sixteenth; **8ths** swing the second eighth of each beat, for a shuffle.' },
      { title: 'More and Sends', text: '**More** shows the humanize and pan knobs. **Sends** shows the kit\'s effect sends, and before them the selected drum\'s own two, **Delay** and **Reverb**.' },
      { title: 'A drum\'s own sends', text: 'Each is that drum\'s share of what the kit sends to the delay or the reverb. Every drum starts at 100%. Turn one down to keep it out: a dry kick under a snare with reverb on it.' },
      { title: 'The recorded kits', text: 'Recorded, Recorded: Gogodze (a 1970s kit) and Recorded: Swirly (a punk and indie kit) are kits of real drums, each fetched the first time it is chosen. Tune plays a recording faster or slower, **Decay** shortens its ring, and Tone darkens it below the middle.' },
      { title: 'Other percussion', text: 'Some drums have a **Voice** menu in any kit: the Clap can be a tambourine, a shaker or a cowbell, the Snare a cross-stick, the Low Tom a conga and the High Tom a bongo.' },
      { title: 'Your own sounds', text: '**Sound** puts an imported sample on the selected drum. **Import Kit** takes several files at once and matches each to a drum by its name, such as “Kick” or “HH Open”; check the matches before using them. **SoundFont Kit** takes a SoundFont (.sf2) drum kit. Samples stay in this browser.' },
    ],
  },
  {
    id: 'help-mixer', title: 'Mixer', entries: [
      { title: 'Every level in one place', text: 'A strip for each synth lane, each guest instrument, each audio track, each drum and the whole kit, the effect returns and the main volume. A fader here and the knob in its own unit are one setting.' },
      { title: 'A strip', text: 'Pan, then the fader, then **M** to mute and **S** to solo. Drag a fader, turn the scroll wheel over it, step it with the arrow keys or type a figure under it; a middle click puts it back where it started, and a tap with a finger opens a large slider.' },
      { title: 'The whole kit', text: '**All**, at the end of the drums, is the kit\'s own strip: its fader is the **Master** knob on the drums, **M** mutes the kit and leaves each drum\'s own mute as it was, and **S** plays only the drums, silencing the synths, guests and audio tracks. **M** and **S** are beside the kit\'s name on the drums too.' },
      { title: 'Whose level it is', text: 'A lane\'s and a drum\'s level are the same in every scene, unless the scene has its own sound for the lane. Mutes are kept with each scene, and so is a guest\'s level.' },
      { title: 'Order', text: 'A synth lane\'s strip can be dragged by its name to another lane\'s place, which moves that lane on the rack as well.' },
      { title: 'Picture', text: 'Beside the main volume, the whole mix drawn as a **Wave** or a **Spectrum** (how loud each pitch is, low on the left). It shows the shape of the sound, not a level to mix by.' },
      { title: 'Visualizer', text: 'Opens the mix as moving pictures in a window of its own. Click it or press the arrow keys for the next picture (Kaleidoscope, Plasma, Tunnel, Warp Speed, Vortex, Rainbow Bars, Liquid Scope), double-click for full screen. It never flashes, and moves gently if your device asks for reduced motion.' },
      { title: 'Dropouts and Steadier', text: '**Dropouts** counts how many times this browser\'s audio fell behind and played a gap, heard as a click or crackle (Chrome and Edge only). **Steadier** asks for a larger audio buffer, so there are fewer; a key is then heard a little later. It is used from the next time the page is opened (**Reload** does that). When this device falls behind, the quietest ends of notes are cut short until it keeps up, and the mixer says so; an export always has them whole.' },
    ],
  },
  {
    id: 'help-effects', title: 'Effects', entries: [
      { title: 'One set for the whole rack', text: 'Drive, Phaser, Delay, Chorus and Reverb are shared. Each has its own switch, and **Enabled** at the top switches the five of them on and off together.' },
      { title: 'Sends', text: 'An effect is heard only on what is sent to it. A lane\'s sends are on its Sends page, the kit\'s are under **Sends** in the drum strip, and a guest instrument has a Sends button of its own.' },
      { title: 'Aux A and Aux B', text: 'Two more buses, each pointed at an echo, the Hall or a chorus, with a Level for how loud it comes back. Every lane, the drum kit and every guest has a send to each, which starts at nothing.' },
      { title: 'Returns', text: 'Synth Return and Drum Return set how much of the effects comes back into the mix.' },
      { title: 'Three reverbs', text: 'The reverb\'s **Kind** menu chooses **Room**, close and a little grainy, **Hall**, smoother and denser, or **Spring**, as in a guitar amplifier.' },
      { title: 'In time', text: 'The Phaser, the Delay and the Chorus each have a Sync menu that sets them to a note value, so they follow the tempo. Turning the rate or time knob sets a free value again.' },
      { title: 'Master EQ', text: 'Low, Mid and High shape the whole mix, whether or not the effects are enabled.' },
    ],
  },
  {
    id: 'help-projects', title: 'Projects and sharing', entries: [
      { title: 'Saving', text: 'The open project saves itself in this browser as you work. The small word beside its name says where it is: Saved (in this browser), In account, Browser only (signed in, but this project is not in the account), Saving, or Not saving when another tab has the project.' },
      { title: 'All Projects', text: 'Click the project\'s name to see every project in this browser, and open, rename, copy or delete one. **Remove All Projects**, at the end of the list, clears them all, in your account too if you are signed in. **Save a Copy** in the Project menu keeps the project as it is now.' },
      { title: 'Version History', text: 'Earlier versions of the project, kept as you work, up to twenty. Open one as a project of its own, or put the project back to it.' },
      { title: 'Project files', text: '**Export Project** downloads the whole project as a file, with the imported samples it uses where they fit (12 MB in all). **Import Project** adds one to your projects. It never replaces the open project.' },
      { title: 'Clearing your browser', text: 'Projects and samples live in this browser\'s storage. Clearing the site\'s data deletes them, so export what you want to keep, or keep projects in an account.' },
      { title: 'An account', text: 'Optional. With one, the projects you make are kept in it and follow you to any browser you sign in on. Imported samples are not. A project changed in two places at once is kept twice; nothing is overwritten. There is no email on an account, so keep your recovery code: it is the way back in if you forget the password.' },
      { title: 'Share Link', text: 'Makes a link with the whole song inside it. Whoever opens it can listen and keep their own copy. Nothing is uploaded, and no account is needed. Imported samples are not part of it.' },
      { title: 'Short links and your songs page', text: 'Signed in, Share Link can also publish the song and give you a short link, with a description if you like. Later edits are not in it until you press **Update Published Song**. Your songs page lists what you have published, in the order and with the songs you choose, for whoever you give its link to.' },
      { title: 'Live sessions', text: 'Edit and play one project together.', steps: [
        'Choose **Project → Start Live Session** and sign in. Add the project to your account if asked.',
        'Share it with the other person\'s username.',
        'They sign in, and choose **Project → All Projects**, then **Open** under Shared with you.',
        'With the project open on both sides you are connected. Remove a person there to end their access.',
      ] },
      { title: 'Staying in key together', text: 'In a live session with someone else, the line at the top has a **Key** and a **Scale** that are everyone\'s. Anyone can change them, everyone is told, and whoever joins later gets them. Press **Keep me in key** and whatever you play sounds as the nearest note in the key; each person chooses that for themselves. When you leave, your own key comes back.' },
      { title: 'Staying in time together', text: 'While the music plays, what the others play takes a moment to reach you. With **Snap their notes to the beat** on, each note is heard on the step it was played for, the same step for everyone it reaches in time. **Snap my notes to the beat** does the same to what you play: each note waits for the next step, so you hear it where the others do. It is off until you turn it on, as it puts a short wait between the key and the sound.' },
      { title: 'Locking a lane or the drums', text: 'In a live session with someone else, press **Lock** at the top of a synth lane or the drums and only you can change it: its notes, sound, level, mute and automation. The others see **Locked by** and your name, and can still play its keys or drums along with you. Press **Unlock** to let it go; it is also let go when you leave or lose your connection. While someone holds a lock, the others cannot delete a scene, change a time signature or use Reset All, and their undo leaves the locked part alone. The tempo, the effects and the song stay everyone\'s.' },
    ],
  },
  {
    id: 'help-export', title: 'Exporting', entries: [
      { title: 'What and how', text: 'Press **Export**, then choose the open scene or the whole song. It says how long the file will be and shows it being made; a long song can take a while.' },
      { title: 'Audio', text: 'One WAV file, with the tail of the effects at the end.' },
      { title: 'Seamless loop', text: 'The open scene as a WAV that repeats without a gap.' },
      { title: 'Stems', text: 'The open scene as a zip with a WAV for each synth lane, the drums and each guest.' },
      { title: 'MIDI', text: 'The notes as a MIDI file for another program, with the drums on channel 10. No sound is in it. To bring notes in, choose **Project → Import MIDI**; a file is read as 4/4.' },
      { title: 'MP3', text: 'Export makes WAV files. For an MP3, play the song with **Record Session** in the Timeline, then press **Download Session MP3**.' },
    ],
  },
  {
    id: 'help-guests', title: 'Guest instruments', entries: [
      { title: 'What one is', text: 'Another creator\'s web instrument, shown as a unit of its own in the rack. It follows the tempo and the play button, and its sound goes through the mixer. Add one with **Add Guest Instrument** in the Project menu, from the list or by the address of its page.' },
      { title: 'Another site', text: 'A guest is that site\'s page, so the browser contacts that site while the project is open. The page cannot read your projects or your account (except those by Discobot, which share its site). A guest that arrives in a project or a sample song asks before it is loaded.' },
      { title: 'Its controls', text: 'M mutes it and Level sets how loud it is. **Sends** shows its sends to the shared effects, **Hide** folds its page away, **Reload** loads the page again and **Remove** takes it out of the project.' },
      { title: 'Per scene', text: 'Its settings, its level and its mute are kept with each scene, like a lane\'s notes.' },
      { title: 'Exports', text: 'A guest cannot be made into a file directly, so an audio export first plays the music through to record it. Guests are not in a MIDI export.' },
      { title: 'Pictures of the music', text: 'Mirrorball, in the list of guests, draws every lane and drum as it plays, and can show itself in a window of its own for a second screen or a projector. It makes no sound, so an export does not wait for it.' },
      { title: 'Things that ring, and rooms', text: 'Struck, in the list of guests, is an instrument of strings, bars, bells and drumheads, and plays a lane\'s notes. Hollow is a room you draw: give it a lane or the drums and you hear them in there. Both are made for Discobot.' },
      { title: 'Playing a guest from a lane', text: 'Some guests can play a synth lane\'s notes. **Play With**, on the lane\'s Notes level, hands the lane to one: its steps, chords, arpeggiator and live keys then play the guest, which is heard through the lane\'s own level, pan, mute and sends (but not its inserts). → and the guest\'s name show on the lane and its mixer strip. Choose **Its Own Sound** to take it back. A key you play live is heard a little late. Audio exports have it in the lane\'s place.' },
      { title: 'Giving a guest one of your voices', text: 'Some guests, effects pads among them, can take a synth lane, the whole drum kit or one drum and play it through themselves. You choose which inside the guest. The voice then leaves the mix and is heard through the guest, and its strip and name plate say where it has gone (→ and the guest\'s name). Muting it here still silences it. Notes you play live on that voice come back a little late.' },
    ],
  },
  {
    id: 'help-midi', title: 'MIDI', entries: [
      { title: 'Connecting', text: 'Press **MIDI** on the top row and allow it when the browser asks. Safari has no MIDI; the on-screen and computer keyboards always work. All of this is kept in this browser, for every project.' },
      { title: 'Channels', text: 'Choose the channel each lane, the open lane and the drums are played from, so switching your controller\'s channel switches what it plays. The second column is the channel each goes out on.' },
      { title: 'Inputs', text: 'Each controller can be sent by channel, to one lane, to the drums, or nowhere. Choose live, record or step mode at the top.' },
      { title: 'Pads', text: 'Press **Learn** beside a drum and hit a pad on the controller to make that pad play it. Reset pads puts the usual notes back.' },
      { title: 'Controller knobs', text: 'Choose a parameter, press **Learn** and turn a knob to tie the two.' },
      { title: 'Pitch bend, wheel and pedal', text: 'Pitch bend bends the lane by two semitones, the mod wheel (CC 1) drives any route whose source is Mod wheel, aftertouch is Pressure among the same sources, and the sustain pedal (CC 64) keeps notes sounding. They are played live and are not recorded or exported.' },
      { title: 'Outputs', text: 'Turn on what each connected device is sent: **Notes** and **Clock** from the sequencer, **Played** for what you play, and **Thru** for a controller\'s notes on channels no part plays. **Panic** stops every note here and on every output.' },
      { title: 'Follow clock', text: 'Starts and stops the music with another device\'s MIDI clock and plays at its tempo, which is shown as CLOCK and not saved.' },
    ],
  },
  {
    id: 'help-looks', title: 'Layout and colours', entries: [
      { title: 'Colour Scheme', text: 'In the Project menu: Studio, Daylight, High Contrast, Midnight, or Match This Device. It is this browser\'s, not the project\'s.' },
      { title: 'New Look and Classic Look', text: 'The last button on the top bar, or on a phone in More controls, changes how the rack is drawn: **New Look** has painted panels with dark glass behind everything that lights up, and **Classic Look** goes back. It is this browser\'s, not the project\'s, and works with every colour scheme and with the desk.' },
      { title: 'Desk layout', text: '**Try the Desk Layout** in the Project menu puts everything on one screen: the tracks in a list with their steps, and a dock below that shows the track, the mixer or the effects. Press a track\'s name to open it in the dock, and drag the dock\'s edge to size it. **Patterns** and **Song** switch what the middle shows. **Back to the Rack** returns.' },
      { title: 'Folding units away', text: 'The **▾** in a unit\'s corner folds it down to its name plate. This browser remembers it.' },
      { title: 'Kids Mode', text: 'In the Project menu. Big pads, a picture grid for building a beat and one play button for a small child, on a page of its own that cannot change your projects. Hold “Hold to leave” for three seconds to come back.' },
      { title: 'Reset All', text: 'In the Project menu: clears every lane, the drums and the effects of the open project. Undo brings them back.' },
    ],
  },
  {
    id: 'help-trouble', title: 'When something is wrong', entries: [
      { title: 'There is no sound', text: '', steps: [
        'Click anywhere on the page: a browser keeps a page silent until you have.',
        'Check the **Volume** and **Mute** on the top row, and that the browser tab and the device are not muted.',
        'Check **M** and **S** on the lanes and the drums. One part on solo silences the rest, and mutes can differ from scene to scene.',
      ] },
      { title: 'A part is silent in one scene', text: 'That scene may have it muted, or have no notes for it. Open the scene and look at the lane\'s **M** and its steps.' },
      { title: 'It crackles', text: 'This computer is falling behind. Try **Steadier** in the mixer, switch off effects you are not using, close other tabs, or use fewer guests.' },
      { title: 'A knob does nothing', text: 'It may be automated: a lamp at its shoulder shows that the row under the steps is moving it. In Song mode, a line in the Timeline comes before both.' },
      { title: 'A sample is missing', text: 'Samples stay in the browser they were imported in. Links and accounts carry the notes without them; a saved project file carries both.' },
      { title: 'It says Not saving', text: 'Another tab has the same project open. Choose which version to keep in the message at the top.' },
    ],
  },
  {
    id: 'help-keys', title: 'Keys', entries: [
      { title: 'Every shortcut', text: 'Shift + ? shows them all in one list, with a search; so does **Keyboard Shortcuts** at the top of Help.' },
      { title: 'Play notes from the computer keyboard', text: 'The A S D F G H J K L row is the white keys and W E T Y U O P the black keys, on the open lane. Z and X shift the octave.' },
      { title: 'Play and stop', text: 'Space. When a button has the keyboard, Space presses that button instead; in a text field it types a space.' },
      { title: 'Move along the steps', text: 'With a step selected, the left and right arrow keys select the one before or after it.' },
      { title: 'Without a mouse', text: 'Tab stops once on a row of steps, on the drum grid, on the piano roll and on the on-screen keys. From there the arrow keys move from one to the next, Home and End go to the ends, and Space or Enter presses the one you are on.' },
      { title: 'Tap tempo', text: 'Shift + T' },
      { title: 'Undo and redo', text: 'Ctrl/Cmd + Z, and Ctrl/Cmd + Shift + Z or Ctrl/Cmd + Y.' },
    ],
  },
  {
    id: 'help-credits', title: 'Credits', entries: [
      { title: 'Recorded sounds', text: 'Every recording in Discobot was given away by its makers under CC0, which lets anyone use it for anything. With thanks to the Versilian Community Sample Library and VSCO 2 Community Edition (Versilian Studios; the pianos and organ sampled by Simon Dalzell of Ivy Audio), the Adventure Kid Waveforms (Kristoffer Ekstrand), and Karoryfer Samples (Gogodze Phu Vol II, Swirly Drums and Caveman Cosmonaut).' },
      { title: 'Software', text: 'React (MIT), @tonejs/midi and midi-file (MIT), LAME through lamejs for MP3s (GNU LGPL version 3), and eSpeak NG for the Vocoder\'s voice (GNU GPL version 3).' },
      { title: 'Fonts', text: 'Barlow Condensed, Doto, IBM Plex Sans, IBM Plex Sans Condensed, IBM Plex Mono, Instrument Sans, Martian Mono and Share Tech Mono, under the SIL Open Font License, bundled through Fontsource.' },
      { title: 'Names', text: 'Discobot\'s models, kits and effects are its own, named for how they sound. They are not copies of any maker\'s instrument, and no maker has anything to do with them.' },
    ],
  },
];
