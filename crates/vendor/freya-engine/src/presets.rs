//! What each genre asks of each role. A preset is a starting chain, a level
//! against the loudest thing in the mix, and where it sits from left to
//! right; the helper (`auto`) fits it to the actual sound.

use serde::Serialize;

use crate::model::{Band, Chain, Comp, Genre, Master, Role, Space};

#[derive(Clone, Debug)]
pub struct RolePreset {
    pub chain: Chain,
    /// Loudness against the loudest role, in LU (0 or below).
    pub level: f32,
    /// How far under the track's usual peaks the compressor starts, in dB.
    pub depth: f32,
    /// How far apart several tracks of this role are spread, 0 to 1.
    pub spread: f32,
    /// Where a single mono track of this role sits.
    pub pan: f32,
}

fn comp(ratio: f32, attack_ms: f32, release_ms: f32) -> Comp {
    Comp { thresh_db: 0.0, ratio, attack_ms, release_ms, makeup_db: 0.0 }
}

/// The role as most music treats it.
fn base(role: Role) -> RolePreset {
    let mut c = Chain::default();
    let (level, depth, spread, pan);
    match role {
        Role::Kick => {
            c.low_cut = 30.0;
            c.eq = [Band::low(70.0, 2.0), Band::bell(350.0, -3.0, 1.2), Band::bell(4000.0, 2.5, 1.2), Band::high(10000.0, 0.0)];
            c.comp = comp(4.0, 15.0, 80.0);
            c.width = 0.0;
            (level, depth, spread, pan) = (-3.0, 8.0, 0.0, 0.0);
        }
        Role::Snare => {
            c.low_cut = 90.0;
            c.eq = [Band::low(200.0, 1.5), Band::bell(500.0, -2.0, 1.2), Band::bell(5000.0, 2.5, 1.0), Band::high(10000.0, 1.5)];
            c.comp = comp(4.0, 8.0, 120.0);
            c.reverb = 0.18;
            (level, depth, spread, pan) = (-3.0, 8.0, 0.0, 0.0);
        }
        Role::Toms => {
            c.low_cut = 60.0;
            c.eq = [Band::low(100.0, 1.5), Band::bell(400.0, -4.0, 1.2), Band::bell(4500.0, 3.0, 1.0), Band::high(10000.0, 0.0)];
            c.comp = comp(3.0, 12.0, 120.0);
            c.reverb = 0.12;
            (level, depth, spread, pan) = (-7.0, 7.0, 0.6, 0.0);
        }
        Role::Hats => {
            c.low_cut = 300.0;
            c.eq = [Band::low(400.0, 0.0), Band::bell(600.0, -1.5, 1.0), Band::bell(3500.0, -1.5, 1.5), Band::high(10000.0, 1.5)];
            (level, depth, spread, pan) = (-13.0, 0.0, 0.5, 0.25);
        }
        Role::Drums => {
            c.low_cut = 30.0;
            c.eq = [Band::low(70.0, 1.5), Band::bell(350.0, -2.5, 1.0), Band::bell(4500.0, 2.0, 0.9), Band::high(10000.0, 1.5)];
            c.comp = comp(3.0, 20.0, 100.0);
            c.drive = 0.1;
            c.reverb = 0.06;
            (level, depth, spread, pan) = (-1.0, 7.0, 0.0, 0.0);
        }
        Role::Perc => {
            c.low_cut = 150.0;
            c.eq[3] = Band::high(9000.0, 1.5);
            c.comp = comp(2.5, 10.0, 100.0);
            c.reverb = 0.15;
            (level, depth, spread, pan) = (-12.0, 6.0, 0.7, -0.35);
        }
        Role::Bass => {
            c.low_cut = 35.0;
            c.high_cut = 6000.0;
            c.eq = [Band::low(80.0, 1.5), Band::bell(300.0, -2.5, 1.0), Band::bell(900.0, 1.5, 1.0), Band::high(4000.0, 0.0)];
            c.comp = comp(4.0, 20.0, 150.0);
            c.drive = 0.15;
            c.width = 0.0;
            c.duck = 0.25;
            (level, depth, spread, pan) = (-4.0, 10.0, 0.0, 0.0);
        }
        Role::Sub => {
            c.low_cut = 25.0;
            c.high_cut = 4000.0;
            c.eq = [Band::low(55.0, 2.0), Band::bell(250.0, -2.0, 1.0), Band::bell(900.0, 0.0, 1.0), Band::high(3000.0, 0.0)];
            c.comp = comp(3.0, 20.0, 150.0);
            c.drive = 0.3;
            c.width = 0.0;
            c.duck = 0.35;
            (level, depth, spread, pan) = (-2.0, 8.0, 0.0, 0.0);
        }
        Role::Guitar => {
            c.low_cut = 90.0;
            c.high_cut = 11000.0;
            c.eq = [Band::low(120.0, 0.0), Band::bell(300.0, -2.0, 1.0), Band::bell(3000.0, 1.5, 0.9), Band::high(8000.0, 0.0)];
            c.comp = comp(2.0, 25.0, 120.0);
            (level, depth, spread, pan) = (-7.0, 5.0, 1.0, -0.3);
        }
        Role::Lead => {
            c.low_cut = 120.0;
            c.eq = [Band::low(150.0, 0.0), Band::bell(350.0, -1.5, 1.0), Band::bell(2500.0, 2.0, 0.9), Band::high(9000.0, 0.0)];
            c.comp = comp(3.0, 15.0, 120.0);
            c.reverb = 0.15;
            c.echo = 0.2;
            (level, depth, spread, pan) = (-5.0, 7.0, 0.4, 0.0);
        }
        Role::Acoustic => {
            c.low_cut = 80.0;
            c.eq = [Band::low(120.0, -1.5), Band::bell(250.0, -2.5, 1.0), Band::bell(5000.0, 1.5, 0.8), Band::high(10000.0, 2.0)];
            c.comp = comp(2.5, 20.0, 150.0);
            c.reverb = 0.15;
            (level, depth, spread, pan) = (-6.0, 6.0, 0.7, -0.2);
        }
        Role::Keys => {
            c.low_cut = 70.0;
            c.eq = [Band::low(100.0, 0.0), Band::bell(300.0, -2.0, 1.0), Band::bell(3000.0, 1.0, 0.8), Band::high(9000.0, 0.0)];
            c.comp = comp(2.0, 20.0, 150.0);
            c.reverb = 0.12;
            c.width = 1.1;
            (level, depth, spread, pan) = (-9.0, 5.0, 0.6, 0.3);
        }
        Role::Synth => {
            c.low_cut = 100.0;
            c.eq = [Band::low(120.0, 0.0), Band::bell(350.0, -2.0, 1.0), Band::bell(3000.0, 0.0, 1.0), Band::high(9000.0, 1.0)];
            c.width = 1.25;
            c.reverb = 0.2;
            c.duck = 0.15;
            (level, depth, spread, pan) = (-10.0, 0.0, 0.8, 0.0);
        }
        Role::Vocal => {
            c.low_cut = 90.0;
            c.eq = [Band::low(120.0, 0.0), Band::bell(250.0, -2.5, 1.0), Band::bell(3500.0, 2.5, 0.8), Band::high(11000.0, 2.5)];
            c.comp = comp(4.0, 8.0, 120.0);
            c.deess = 0.5;
            c.reverb = 0.16;
            c.echo = 0.1;
            (level, depth, spread, pan) = (0.0, 10.0, 0.3, 0.0);
        }
        Role::Backing => {
            c.low_cut = 130.0;
            c.eq = [Band::low(150.0, 0.0), Band::bell(300.0, -3.0, 1.0), Band::bell(3000.0, 1.0, 0.8), Band::high(10000.0, 2.0)];
            c.comp = comp(4.0, 8.0, 120.0);
            c.deess = 0.4;
            c.reverb = 0.25;
            c.width = 1.2;
            (level, depth, spread, pan) = (-8.0, 10.0, 0.8, 0.0);
        }
        Role::Fx => {
            c.low_cut = 60.0;
            c.reverb = 0.1;
            (level, depth, spread, pan) = (-12.0, 0.0, 0.5, 0.0);
        }
        Role::Mix => {
            (level, depth, spread, pan) = (0.0, 0.0, 0.0, 0.0);
        }
    }
    RolePreset { chain: c, level, depth, spread, pan }
}

/// What a genre asks of a role.
pub fn role_preset(genre: Genre, role: Role) -> RolePreset {
    use Role::*;
    let mut p = base(role);
    if role == Mix {
        return p;
    }
    let c = &mut p.chain;
    match genre {
        Genre::Lofi => match role {
            // dusty drums, a dull top, and everything breathing with the kick
            Kick => { c.high_cut = 7000.0; c.drive = 0.3; c.eq[2].db = 0.0; p.level = -2.0; }
            Snare => { c.high_cut = 9000.0; c.drive = 0.25; c.eq[3].db = -1.0; c.reverb = 0.2; p.level = -4.0; }
            Hats => { c.high_cut = 8500.0; c.eq[3].db = -2.0; p.level = -15.0; }
            Drums => { c.high_cut = 9000.0; c.drive = 0.3; c.eq[3].db = -1.5; c.comp.ratio = 4.0; p.depth = 9.0; p.level = -1.0; }
            Bass | Sub => { c.high_cut = 2500.0; c.drive = 0.25; c.duck = 0.4; p.level = -3.0; }
            Keys => { c.high_cut = 7000.0; c.chorus = 0.3; c.reverb = 0.25; c.duck = 0.45; c.drive = 0.15; p.level = -3.0; p.pan = 0.0; }
            Synth => { c.high_cut = 7500.0; c.chorus = 0.25; c.reverb = 0.3; c.duck = 0.45; p.level = -6.0; }
            Guitar | Acoustic | Lead => { c.high_cut = 6500.0; c.chorus = 0.2; c.reverb = 0.25; c.duck = 0.4; c.comp = Comp { ratio: 2.0, ..c.comp }; p.level = -5.0; p.spread = 0.5; }
            Vocal => { c.high_cut = 9000.0; c.eq[3].db = 0.0; c.drive = 0.15; c.reverb = 0.25; c.echo = 0.2; c.duck = 0.2; p.level = -3.0; }
            Backing => { c.high_cut = 8000.0; c.reverb = 0.35; c.duck = 0.25; p.level = -10.0; }
            Fx => { c.high_cut = 9000.0; c.duck = 0.3; p.level = -14.0; }
            _ => {}
        },
        Genre::Acoustic => match role {
            // a voice and a guitar in a room: little compression, nothing pumping
            Vocal => { c.comp.ratio = 3.0; p.depth = 8.0; c.deess = 0.4; c.reverb = 0.22; c.echo = 0.05; c.eq[2].db = 2.0; }
            Acoustic => { c.comp.ratio = 2.0; p.depth = 4.0; c.reverb = 0.2; p.level = -3.0; p.spread = 0.8; p.pan = 0.0; }
            Guitar | Lead => { c.comp.ratio = 2.0; c.reverb = 0.2; p.level = -6.0; p.spread = 0.7; }
            Keys => { c.reverb = 0.2; p.level = -5.0; }
            Backing => { c.reverb = 0.3; p.level = -9.0; }
            Bass | Sub => { c.duck = 0.0; c.drive = 0.05; p.level = -7.0; }
            Kick => { c.eq[2].db = 1.0; c.comp.ratio = 3.0; p.level = -8.0; }
            Snare => { c.comp.ratio = 3.0; c.reverb = 0.22; p.level = -9.0; }
            Drums => { c.drive = 0.0; c.comp.ratio = 2.0; c.reverb = 0.12; p.level = -7.0; }
            Perc => { c.reverb = 0.2; p.level = -9.0; }
            Synth => { c.duck = 0.0; c.reverb = 0.3; p.level = -11.0; }
            _ => {}
        },
        Genre::Metalcore => match role {
            // a kick that clicks, a wall of guitars hard left and right, a bass that clanks under it
            Kick => { c.eq = [Band::low(60.0, 3.0), Band::bell(350.0, -6.0, 1.4), Band::bell(4500.0, 6.0, 1.2), Band::high(9000.0, 2.0)]; c.comp = comp(6.0, 5.0, 60.0); p.depth = 10.0; p.level = -1.0; }
            Snare => { c.eq = [Band::low(200.0, 3.0), Band::bell(500.0, -3.0, 1.2), Band::bell(5000.0, 4.0, 1.0), Band::high(10000.0, 2.0)]; c.comp = comp(5.0, 6.0, 100.0); c.reverb = 0.15; p.depth = 10.0; p.level = -1.0; }
            Toms => { c.eq[1].db = -5.0; c.eq[2].db = 4.0; c.comp.ratio = 4.0; p.level = -5.0; p.spread = 0.7; }
            Hats => { c.low_cut = 400.0; c.eq[2] = Band::bell(4000.0, -2.0, 1.5); p.level = -12.0; p.spread = 0.7; }
            Drums => { c.eq = [Band::low(65.0, 2.5), Band::bell(350.0, -4.0, 1.0), Band::bell(4500.0, 3.5, 0.9), Band::high(10000.0, 2.0)]; c.comp = comp(4.0, 10.0, 80.0); c.drive = 0.15; p.depth = 9.0; p.level = 0.0; }
            Guitar => { c.low_cut = 100.0; c.high_cut = 9500.0; c.eq = [Band::low(120.0, 0.0), Band::bell(350.0, -2.5, 1.0), Band::bell(1500.0, 1.0, 0.8), Band::bell(4000.0, -1.5, 2.0)]; c.comp = Comp::OFF; p.level = -5.0; p.spread = 1.0; }
            Lead => { c.reverb = 0.2; c.echo = 0.25; p.level = -4.0; }
            Bass => { c.low_cut = 40.0; c.eq = [Band::low(80.0, 2.0), Band::bell(300.0, -3.0, 1.0), Band::bell(800.0, 2.0, 1.0), Band::bell(2500.0, 2.5, 1.0)]; c.drive = 0.45; c.comp = comp(6.0, 10.0, 120.0); c.duck = 0.15; p.depth = 12.0; p.level = -4.0; }
            Vocal => { c.comp = comp(6.0, 5.0, 90.0); c.drive = 0.15; c.eq[2].db = 3.0; c.reverb = 0.08; c.echo = 0.12; p.depth = 12.0; p.level = -1.0; }
            Backing => { c.reverb = 0.2; p.level = -7.0; p.spread = 0.9; }
            Synth => { c.duck = 0.0; p.level = -11.0; }
            Keys => { p.level = -11.0; }
            _ => {}
        },
        Genre::Pop => match role {
            // the voice in front of everything, bright; the low end makes room for the kick
            Vocal => { c.comp = comp(4.0, 6.0, 100.0); c.eq[3].db = 3.0; c.deess = 0.55; c.reverb = 0.15; c.echo = 0.15; p.depth = 11.0; }
            Backing => { c.width = 1.3; p.spread = 0.9; }
            Kick => { p.level = -2.0; }
            Snare => { c.reverb = 0.2; p.level = -3.0; }
            Bass | Sub => { c.duck = 0.3; p.level = -4.0; }
            Synth => { c.width = 1.35; c.duck = 0.2; p.level = -9.0; }
            Keys => { c.duck = 0.1; p.level = -9.0; }
            Guitar | Acoustic => { p.level = -10.0; p.spread = 0.8; }
            Drums => { p.level = -1.5; }
            _ => {}
        },
        Genre::Trap => match role {
            // the 808 is the song; hats up and wide; the voice bright with an echo behind it
            Sub => { c.eq[0] = Band::low(50.0, 2.0); c.drive = 0.45; c.duck = 0.5; p.level = 0.0; }
            Bass => { c.high_cut = 4000.0; c.drive = 0.4; c.duck = 0.5; p.level = -1.0; }
            Kick => { c.eq[2] = Band::bell(3500.0, 3.5, 1.2); c.comp = comp(4.0, 10.0, 60.0); p.level = -2.0; }
            Snare => { c.eq[3].db = 3.0; c.reverb = 0.2; p.level = -3.0; }
            Hats => { c.eq[3].db = 3.0; c.width = 1.2; p.level = -9.0; p.spread = 0.6; p.pan = 0.0; }
            Drums => { c.eq[3].db = 2.5; p.level = -1.0; }
            Perc => { c.echo = 0.15; p.level = -10.0; p.spread = 0.8; }
            Vocal => { c.comp = comp(5.0, 5.0, 90.0); c.eq[3].db = 3.5; c.reverb = 0.14; c.echo = 0.22; p.depth = 12.0; p.level = -1.0; }
            Backing => { c.echo = 0.3; c.reverb = 0.2; p.level = -8.0; p.spread = 1.0; }
            Synth | Keys => { c.high_cut = 10000.0; c.width = 1.2; c.duck = 0.15; c.reverb = 0.2; p.level = -8.0; }
            Guitar | Acoustic | Lead => { c.reverb = 0.2; c.duck = 0.15; p.level = -9.0; p.spread = 0.6; }
            _ => {}
        },
        Genre::PostPunk => match role {
            // the bass carries the tune, with chorus; thin guitars in a big cold room; the voice inside it
            Bass => { c.high_cut = 7000.0; c.eq[2] = Band::bell(900.0, 3.0, 1.0); c.chorus = 0.35; c.drive = 0.25; c.duck = 0.0; p.level = -1.0; }
            Guitar => { c.low_cut = 150.0; c.eq[2] = Band::bell(3000.0, 2.0, 0.9); c.chorus = 0.45; c.reverb = 0.25; c.echo = 0.2; p.level = -6.0; p.spread = 0.8; }
            Lead => { c.chorus = 0.35; c.reverb = 0.3; c.echo = 0.3; p.level = -5.0; }
            Acoustic => { c.chorus = 0.2; c.reverb = 0.25; }
            Kick => { p.level = -3.0; }
            Snare => { c.reverb = 0.3; c.eq[0].db = 2.0; p.level = -2.0; }
            Drums => { c.reverb = 0.15; p.level = -2.0; }
            Hats => { p.level = -12.0; }
            Vocal => { c.comp.ratio = 3.0; c.eq[3].db = 1.0; c.reverb = 0.3; c.echo = 0.25; p.level = -2.0; }
            Backing => { c.reverb = 0.35; c.echo = 0.2; p.level = -9.0; }
            Synth => { c.chorus = 0.3; c.reverb = 0.3; c.duck = 0.0; p.level = -7.0; }
            Keys => { c.chorus = 0.2; c.reverb = 0.25; p.level = -8.0; }
            _ => {}
        },
        Genre::Punk => match role {
            // loud, dry and in the room: guitars up, voice up front, nothing polished
            Guitar => { c.eq[2] = Band::bell(2000.0, 1.5, 0.9); p.level = -4.0; p.spread = 1.0; }
            Lead => { c.reverb = 0.08; c.echo = 0.1; p.level = -4.0; }
            Bass => { c.eq[2] = Band::bell(1000.0, 2.5, 1.0); c.drive = 0.35; c.duck = 0.0; p.level = -4.0; }
            Drums => { c.drive = 0.15; c.reverb = 0.04; p.level = -1.0; }
            Kick => { p.level = -2.0; }
            Snare => { c.eq[2].db = 3.0; c.reverb = 0.08; p.level = -1.0; }
            Hats => { p.level = -11.0; }
            Vocal => { c.comp = comp(5.0, 5.0, 90.0); c.drive = 0.1; c.reverb = 0.06; c.echo = 0.06; p.depth = 11.0; p.level = -1.0; }
            Backing => { c.reverb = 0.1; c.width = 1.3; p.level = -6.0; p.spread = 1.0; }
            _ => {}
        },
        Genre::PostHardcore => match role {
            // heavy like metalcore but with air: leads swimming in echo, a sung voice over the wall
            Kick => { c.eq = [Band::low(65.0, 2.5), Band::bell(350.0, -4.5, 1.3), Band::bell(4500.0, 4.0, 1.2), Band::high(9000.0, 1.5)]; c.comp = comp(5.0, 8.0, 70.0); p.depth = 9.0; p.level = -2.0; }
            Snare => { c.eq[2].db = 3.5; c.comp.ratio = 5.0; p.level = -1.5; }
            Toms => { p.level = -6.0; p.spread = 0.7; }
            Hats => { c.low_cut = 350.0; p.level = -12.0; p.spread = 0.7; }
            Drums => { c.eq[1].db = -3.5; c.eq[2].db = 3.0; c.comp.ratio = 4.0; c.drive = 0.15; p.depth = 8.0; p.level = -0.5; }
            Guitar => { c.low_cut = 100.0; c.high_cut = 10000.0; c.eq[1] = Band::bell(350.0, -2.0, 1.0); c.eq[2] = Band::bell(3000.0, 1.0, 0.9); c.comp = Comp::OFF; p.level = -5.0; p.spread = 1.0; }
            Lead => { c.reverb = 0.3; c.echo = 0.3; p.level = -5.0; p.spread = 0.6; }
            Bass => { c.eq[2] = Band::bell(800.0, 2.0, 1.0); c.drive = 0.3; c.comp = comp(5.0, 12.0, 120.0); c.duck = 0.15; p.depth = 11.0; p.level = -4.0; }
            Vocal => { c.comp = comp(5.0, 5.0, 90.0); c.eq[2].db = 3.0; c.reverb = 0.14; c.echo = 0.16; p.depth = 11.0; }
            Backing => { c.reverb = 0.22; p.level = -7.0; p.spread = 0.9; }
            Synth => { c.duck = 0.1; p.level = -10.0; }
            _ => {}
        },
        Genre::HardRock => match role {
            // a real kit in a room, guitars with their mids, a solo that comes forward
            Guitar => { c.eq = [Band::low(120.0, 0.0), Band::bell(300.0, -1.5, 1.0), Band::bell(800.0, 1.0, 0.8), Band::bell(3500.0, 1.5, 0.9)]; p.level = -4.0; p.spread = 0.9; }
            Lead => { c.echo = 0.25; c.reverb = 0.15; p.level = -3.0; }
            Vocal => { c.reverb = 0.16; c.echo = 0.15; p.level = -1.0; }
            Backing => { p.level = -7.0; p.spread = 0.9; }
            Drums => { c.reverb = 0.12; p.level = -1.5; }
            Kick => { c.eq[2] = Band::bell(4000.0, 2.0, 1.2); p.level = -3.0; }
            Snare => { c.eq[0].db = 2.0; c.reverb = 0.25; p.level = -2.0; }
            Toms => { c.reverb = 0.18; p.level = -6.0; }
            Bass => { c.drive = 0.2; c.duck = 0.1; p.level = -4.0; }
            Keys => { c.drive = 0.15; p.level = -9.0; }
            _ => {}
        },
    }
    p
}

/// The room and the echo a genre likes.
pub fn space(genre: Genre) -> Space {
    let (decay, damp, predelay_ms, echo_ms, echo_feedback, echo_tone) = match genre {
        Genre::Lofi => (1.8, 0.7, 20.0, 380.0, 0.35, 0.2),
        Genre::Acoustic => (1.9, 0.45, 25.0, 300.0, 0.2, 0.4),
        Genre::Metalcore => (1.0, 0.5, 10.0, 375.0, 0.3, 0.45),
        Genre::Pop => (1.6, 0.35, 30.0, 350.0, 0.3, 0.5),
        Genre::Trap => (2.0, 0.4, 35.0, 300.0, 0.4, 0.45),
        Genre::PostPunk => (2.2, 0.35, 20.0, 180.0, 0.25, 0.4),
        Genre::Punk => (0.8, 0.5, 5.0, 120.0, 0.15, 0.4),
        Genre::PostHardcore => (1.6, 0.4, 20.0, 400.0, 0.35, 0.5),
        Genre::HardRock => (1.5, 0.4, 20.0, 380.0, 0.25, 0.4),
    };
    Space { decay, damp, predelay_ms, echo_ms, echo_feedback, echo_tone }
}

/// The master a genre likes. Its gain and its compressor's threshold are
/// fitted to the mix by the helper.
pub fn master(genre: Genre) -> Master {
    let mut m = Master::default();
    let glue = |ratio, attack_ms, release_ms| Comp { thresh_db: 0.0, ratio, attack_ms, release_ms, makeup_db: 0.0 };
    match genre {
        Genre::Lofi => {
            m.target_lufs = -16.0;
            m.eq = [Band::low(90.0, 1.5), Band::bell(300.0, 0.0, 0.8), Band::bell(3500.0, -1.0, 0.8), Band::high(9000.0, -3.0)];
            m.comp = glue(2.0, 30.0, 250.0);
            m.tape = 0.45;
            m.lofi = 0.45;
            m.width = 0.95;
            m.mono_below = 120.0;
        }
        Genre::Acoustic => {
            m.target_lufs = -16.0;
            m.eq[3] = Band::high(12000.0, 1.0);
            m.comp = glue(1.5, 30.0, 200.0);
            m.tape = 0.1;
        }
        Genre::Metalcore => {
            m.target_lufs = -9.0;
            m.eq = [Band::low(80.0, 1.0), Band::bell(300.0, -1.0, 0.8), Band::bell(3500.0, 0.0, 0.8), Band::high(10000.0, 1.5)];
            m.comp = glue(2.0, 30.0, 100.0);
            m.tape = 0.2;
            m.width = 1.05;
            m.mono_below = 120.0;
        }
        Genre::Pop => {
            m.target_lufs = -10.0;
            m.eq = [Band::low(80.0, 1.0), Band::bell(300.0, -0.5, 0.8), Band::bell(3500.0, 0.0, 0.8), Band::high(11000.0, 2.0)];
            m.comp = glue(2.0, 30.0, 150.0);
            m.tape = 0.1;
            m.width = 1.1;
            m.mono_below = 110.0;
        }
        Genre::Trap => {
            m.target_lufs = -9.0;
            m.eq = [Band::low(60.0, 2.0), Band::bell(300.0, -1.0, 0.8), Band::bell(3500.0, 0.0, 0.8), Band::high(10000.0, 2.0)];
            m.comp = glue(2.0, 20.0, 120.0);
            m.tape = 0.25;
            m.width = 1.1;
            m.mono_below = 100.0;
        }
        Genre::PostPunk => {
            m.target_lufs = -11.0;
            m.eq[2] = Band::bell(3500.0, 1.0, 0.8);
            m.comp = glue(2.0, 30.0, 180.0);
            m.tape = 0.3;
        }
        Genre::Punk => {
            m.target_lufs = -9.5;
            m.eq[2] = Band::bell(2500.0, 1.0, 0.8);
            m.eq[3] = Band::high(10000.0, 1.5);
            m.comp = glue(2.5, 20.0, 120.0);
            m.tape = 0.3;
        }
        Genre::PostHardcore => {
            m.target_lufs = -9.0;
            m.eq = [Band::low(80.0, 1.0), Band::bell(300.0, -1.0, 0.8), Band::bell(3500.0, 0.0, 0.8), Band::high(10000.0, 1.5)];
            m.comp = glue(2.0, 30.0, 120.0);
            m.tape = 0.2;
            m.mono_below = 110.0;
        }
        Genre::HardRock => {
            m.target_lufs = -10.0;
            m.eq[0] = Band::low(90.0, 1.0);
            m.eq[3] = Band::high(10000.0, 1.0);
            m.comp = glue(2.0, 30.0, 150.0);
            m.tape = 0.3;
        }
    }
    m
}

/// A genre in a sentence, for a person choosing one.
pub fn about(genre: Genre) -> &'static str {
    match genre {
        Genre::Lofi => "dusty drums, a dull top, tape and vinyl on the master; everything breathes with the kick",
        Genre::Acoustic => "a voice and a guitar in a room: light compression, a natural reverb, nothing pumping",
        Genre::Metalcore => "a kick that clicks, guitars hard left and right, a distorted bass under them, loud and tight",
        Genre::Pop => "the voice bright and in front, a wide chorus of everything else, a low end that makes room for the kick",
        Genre::Trap => "the 808 is the song: sub in mono and saturated, hats wide, the voice bright with an echo behind it",
        Genre::PostPunk => "the bass carries the tune with chorus; thin guitars in a big cold room; the voice inside the band",
        Genre::Punk => "loud, dry and in the room: guitars up, the voice up front, nothing polished",
        Genre::PostHardcore => "heavy with air: a wall of guitars, leads swimming in echo, a sung voice over it all",
        Genre::HardRock => "a real kit in a room, guitars with their mids, a solo that comes forward",
    }
}

#[derive(Serialize)]
pub struct GenreInfo {
    pub id: &'static str,
    pub label: &'static str,
    pub about: &'static str,
    pub target_lufs: f32,
}

pub fn genres() -> Vec<GenreInfo> {
    Genre::ALL.iter().map(|g| GenreInfo { id: g.id(), label: g.label(), about: about(*g), target_lufs: master(*g).target_lufs }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_genre_has_a_sane_preset_for_every_role() {
        for g in Genre::ALL {
            let m = master(*g);
            assert!((-18.0..=-7.0).contains(&m.target_lufs));
            let mut top = f32::MIN;
            for r in Role::ALL {
                let p = role_preset(*g, *r);
                top = top.max(p.level);
                assert!(p.level <= 0.0 && p.level >= -16.0, "{g:?} {r:?}");
                assert!((0.0..=1.0).contains(&p.spread));
                let c = &p.chain;
                assert!(c.low_cut < 500.0 && (c.high_cut == 0.0 || c.high_cut > 2000.0), "{g:?} {r:?}");
                for b in &c.eq {
                    assert!(b.db.abs() <= 6.0 && b.hz > 20.0 && b.hz < 16000.0, "{g:?} {r:?}");
                }
                for v in [c.deess, c.drive, c.chorus, c.reverb, c.echo, c.duck] {
                    assert!((0.0..=1.0).contains(&v));
                }
                // what carries the low end is mono
                if matches!(r, Role::Kick | Role::Bass | Role::Sub) {
                    assert_eq!(c.width, 0.0);
                }
            }
            assert!(top > -3.0, "{g:?}: something must lead");
        }
    }
}
