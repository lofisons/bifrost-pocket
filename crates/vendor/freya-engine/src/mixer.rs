//! The audio path. One `Mixer` plays the session live, a block at a time,
//! and the same one renders it offline. Everything runs on one thread: the
//! host calls `set_session` between blocks.

use std::sync::Arc;

use crate::analysis::KWeight;
use crate::dsp::{db_to_gain, gain_to_db, s_curve, soft, Biquad, Chorus, Coefs, Compressor, DeEsser, Echo, Limiter, Lofi, Reverb};
use crate::model::{Audio, Band, BandKind, Chain, Master, Role, Session, Track, BANDS};

pub fn band_coefs(b: &Band, sr: f32) -> Coefs {
    match b.kind {
        BandKind::LowShelf => Coefs::low_shelf(b.hz, b.db, sr),
        BandKind::Bell => Coefs::bell(b.hz, b.db, b.q, sr),
        BandKind::HighShelf => Coefs::high_shelf(b.hz, b.db, sr),
    }
}

/// The cuts and the equaliser of a chain as one curve, in dB at each frequency.
pub fn chain_response(c: &Chain, sr: f32, hz: &[f32]) -> Vec<f32> {
    let mut filters: Vec<Coefs> = c.eq.iter().map(|b| band_coefs(b, sr)).collect();
    if c.low_cut > 0.0 {
        filters.push(Coefs::highpass(c.low_cut, 0.541, sr));
        filters.push(Coefs::highpass(c.low_cut, 1.307, sr));
    }
    if c.high_cut > 0.0 {
        filters.push(Coefs::lowpass(c.high_cut, 0.707, sr));
    }
    hz.iter().map(|f| filters.iter().map(|c| c.response_db(*f, sr)).sum()).collect()
}

/// Saturation: `amount` 0 to 1. Louder goes in, a soft curve bends it, and
/// about the same level comes out.
#[inline]
fn saturate(x: f32, pre: f32, post: f32) -> f32 {
    soft(x * pre) * post
}

fn drive_gains(amount: f32) -> (f32, f32) {
    let pre = db_to_gain(amount.clamp(0.0, 1.0) * 24.0);
    (pre, 1.0 / pre.powf(0.65))
}

/// One track's chain, from the file's sound to just before the fader.
pub struct Strip {
    sr: f32,
    trim: f32,
    low_cut: [Biquad; 2],
    high_cut: Biquad,
    eq: [Biquad; BANDS],
    deesser: DeEsser,
    deess: f32,
    comp: Compressor,
    drive: f32,
    pre: f32,
    post: f32,
    chorus: Chorus,
    chorus_amount: f32,
    width: f32,
}

impl Strip {
    pub fn new(sr: f32) -> Self {
        Strip {
            sr,
            trim: 1.0,
            low_cut: [Biquad::default(); 2],
            high_cut: Biquad::default(),
            eq: [Biquad::default(); BANDS],
            deesser: DeEsser::new(sr),
            deess: 0.0,
            comp: Compressor::new(sr),
            drive: 0.0,
            pre: 1.0,
            post: 1.0,
            chorus: Chorus::new(sr),
            chorus_amount: 0.0,
            width: 1.0,
        }
    }

    pub fn set(&mut self, trim_db: f32, c: &Chain) {
        let sr = self.sr;
        self.trim = db_to_gain(trim_db);
        // a fourth-order Butterworth: 24 dB an octave below the cut
        let (a, b) = if c.low_cut > 0.0 { (Coefs::highpass(c.low_cut, 0.541, sr), Coefs::highpass(c.low_cut, 1.307, sr)) } else { (Coefs::PASS, Coefs::PASS) };
        self.low_cut[0].c = a;
        self.low_cut[1].c = b;
        self.high_cut.c = if c.high_cut > 0.0 { Coefs::lowpass(c.high_cut, 0.707, sr) } else { Coefs::PASS };
        for (f, band) in self.eq.iter_mut().zip(&c.eq) {
            f.c = band_coefs(band, sr);
        }
        self.deess = c.deess.clamp(0.0, 1.0);
        self.comp.set(c.comp.thresh_db, c.comp.ratio, c.comp.attack_ms, c.comp.release_ms, c.comp.makeup_db);
        self.drive = c.drive.clamp(0.0, 1.0);
        (self.pre, self.post) = drive_gains(self.drive);
        self.chorus_amount = c.chorus.clamp(0.0, 1.0);
        self.width = c.width.clamp(0.0, 2.0);
    }

    /// How much the compressor is holding back, in dB.
    pub fn reduction_db(&self) -> f32 {
        self.comp.reduction_db
    }

    #[inline]
    pub fn process(&mut self, l: f32, r: f32) -> (f32, f32) {
        let (mut l, mut r) = (l * self.trim, r * self.trim);
        if !self.low_cut[0].is_pass() {
            (l, r) = self.low_cut[0].stereo(l, r);
            (l, r) = self.low_cut[1].stereo(l, r);
        }
        if !self.high_cut.is_pass() {
            (l, r) = self.high_cut.stereo(l, r);
        }
        for f in &mut self.eq {
            if !f.is_pass() {
                (l, r) = f.stereo(l, r);
            }
        }
        if self.deess > 0.0 {
            (l, r) = self.deesser.stereo(l, r, self.deess);
        }
        if !self.comp.is_off() {
            (l, r) = self.comp.stereo(l, r);
        }
        if self.drive > 0.0 {
            l = saturate(l, self.pre, self.post);
            r = saturate(r, self.pre, self.post);
        }
        if self.chorus_amount > 0.0 {
            (l, r) = self.chorus.stereo(l, r, self.chorus_amount);
        }
        if self.width != 1.0 {
            let (m, s) = ((l + r) * 0.5, (l - r) * 0.5 * self.width);
            l = m + s;
            r = m - s;
        }
        (l, r)
    }
}

/// The master: gain, equaliser, glue, tape, dust, width, and a limiter.
pub struct MasterChain {
    sr: f32,
    gain: f32,
    eq: [Biquad; BANDS],
    comp: Compressor,
    tape: f32,
    pre: f32,
    post: f32,
    lofi: Lofi,
    lofi_amount: f32,
    width: f32,
    side_cut: Biquad,
    limiter: Limiter,
}

impl MasterChain {
    pub fn new(sr: f32) -> Self {
        MasterChain { sr, gain: 1.0, eq: [Biquad::default(); BANDS], comp: Compressor::new(sr), tape: 0.0, pre: 1.0, post: 1.0, lofi: Lofi::new(sr), lofi_amount: 0.0, width: 1.0, side_cut: Biquad::default(), limiter: Limiter::new(sr) }
    }

    pub fn set(&mut self, m: &Master) {
        self.gain = db_to_gain(m.gain_db);
        for (f, band) in self.eq.iter_mut().zip(&m.eq) {
            f.c = band_coefs(band, self.sr);
        }
        self.comp.set(m.comp.thresh_db, m.comp.ratio, m.comp.attack_ms, m.comp.release_ms, m.comp.makeup_db);
        self.tape = m.tape.clamp(0.0, 1.0);
        // tape is gentler than a track's drive: half the push at most
        (self.pre, self.post) = drive_gains(self.tape * 0.5);
        self.lofi_amount = m.lofi.clamp(0.0, 1.0);
        self.width = m.width.clamp(0.0, 2.0);
        self.side_cut.c = if m.mono_below > 0.0 { Coefs::highpass(m.mono_below, 0.707, self.sr) } else { Coefs::PASS };
        self.limiter.set_ceiling(m.ceiling_db);
    }

    /// The delay the limiter adds, in frames.
    pub fn latency(&self) -> usize {
        self.limiter.latency()
    }

    pub fn comp_reduction_db(&self) -> f32 {
        self.comp.reduction_db
    }

    pub fn limiter_reduction_db(&self) -> f32 {
        self.limiter.reduction_db
    }

    #[inline]
    pub fn process(&mut self, l: f32, r: f32) -> (f32, f32) {
        let (mut l, mut r) = (l * self.gain, r * self.gain);
        for f in &mut self.eq {
            if !f.is_pass() {
                (l, r) = f.stereo(l, r);
            }
        }
        if !self.comp.is_off() {
            (l, r) = self.comp.stereo(l, r);
        }
        if self.tape > 0.0 {
            // a little of the curve is lopsided, as tape is: it adds warmth, not only edge
            l = saturate(l + 0.04 * self.tape * l * l, self.pre, self.post);
            r = saturate(r + 0.04 * self.tape * r * r, self.pre, self.post);
        }
        (l, r) = self.lofi.stereo(l, r, self.lofi_amount);
        if self.width != 1.0 || !self.side_cut.is_pass() {
            let m = (l + r) * 0.5;
            let mut s = (l - r) * 0.5 * self.width;
            if !self.side_cut.is_pass() {
                s = self.side_cut.tick(0, s);
            }
            l = m + s;
            r = m - s;
        }
        self.limiter.stereo(l, r)
    }
}

/// What a track is doing right now, for a meter.
#[derive(Clone, Copy, Default)]
pub struct TrackMeter {
    pub peak: f32,
    pub reduction_db: f32,
}

struct Lane {
    audio: Arc<Audio>,
    strip: Strip,
    start: usize,
    gain: f32,
    pan_l: f32,
    pan_r: f32,
    fade_in: f32,
    fade_out: f32,
    reverb: f32,
    echo: f32,
    duck: f32,
    key: bool,
    on: bool,
    meter: f32,
}

const BLOCK: usize = 64;

pub struct Mixer {
    pub sr: f32,
    session: Session,
    lanes: Vec<Lane>,
    reverb: Reverb,
    echo: Echo,
    master: MasterChain,
    master_on: bool,
    length: usize,
    master_fade_in: f32,
    master_fade_out: f32,
    pub pos: usize,
    pub playing: bool,
    /// Loop between two frames while playing.
    pub cycle: Option<(usize, usize)>,
    /// Hear the files as they came, at the level of the mix.
    pub bypass: bool,
    pub bypass_gain: f32,
    duck_env: f32,
    duck_att: f32,
    duck_rel: f32,
    // meters
    pub peak: [f32; 2],
    k: KWeight,
    momentary: f32,
    momentary_coef: f32,
    meter_fall: f32,
}

impl Mixer {
    pub fn new(sr: f32) -> Self {
        Mixer {
            sr,
            session: Session::default(),
            lanes: Vec::new(),
            reverb: Reverb::new(sr),
            echo: Echo::new(sr),
            master: MasterChain::new(sr),
            master_on: true,
            length: 0,
            master_fade_in: 0.0,
            master_fade_out: 0.0,
            pos: 0,
            playing: false,
            cycle: None,
            bypass: false,
            bypass_gain: 1.0,
            duck_env: 0.0,
            duck_att: (-1.0 / (0.004 * sr)).exp(),
            duck_rel: (-1.0 / (0.14 * sr)).exp(),
            peak: [0.0; 2],
            k: KWeight::new(sr),
            momentary: 0.0,
            momentary_coef: (-1.0 / (0.4 * sr)).exp(),
            meter_fall: (-1.0 / (0.35 * sr)).exp().powi(BLOCK as i32),
        }
    }

    /// Take the session and the sound of each of its tracks, in order.
    /// Tracks keep their filter state when only values changed.
    pub fn set_session(&mut self, session: &Session, audio: &[Arc<Audio>]) {
        let sr = self.sr;
        let same = self.lanes.len() == audio.len() && self.lanes.iter().zip(audio).all(|(l, a)| Arc::ptr_eq(&l.audio, a));
        if !same {
            self.lanes = audio.iter().map(|a| Lane { audio: a.clone(), strip: Strip::new(sr), start: 0, gain: 0.0, pan_l: 1.0, pan_r: 1.0, fade_in: 0.0, fade_out: 0.0, reverb: 0.0, echo: 0.0, duck: 0.0, key: false, on: true, meter: 0.0 }).collect();
        }
        let any_solo = session.tracks.iter().any(|t| t.solo);
        let has_kick = session.tracks.iter().any(|t| t.role == Role::Kick && !t.mute);
        self.length = 0;
        for (lane, t) in self.lanes.iter_mut().zip(&session.tracks) {
            lane.strip.set(t.trim_db, &t.chain);
            lane.start = (t.offset.max(0.0) * sr) as usize;
            lane.gain = db_to_gain(t.gain_db);
            (lane.pan_l, lane.pan_r) = pan_gains(t.pan);
            lane.fade_in = t.fade_in.max(0.0) * sr;
            lane.fade_out = t.fade_out.max(0.0) * sr;
            lane.reverb = t.chain.reverb.clamp(0.0, 1.0);
            lane.echo = t.chain.echo.clamp(0.0, 1.0);
            lane.duck = t.chain.duck.clamp(0.0, 1.0);
            // what the others step back for: the kick, or the whole kit when there is no kick of its own
            lane.key = t.role == Role::Kick || (!has_kick && t.role == Role::Drums);
            lane.on = !t.mute && (!any_solo || t.solo);
            self.length = self.length.max(lane.start + lane.audio.frames());
        }
        self.reverb.set(session.space.decay, session.space.damp, session.space.predelay_ms);
        self.echo.set(session.space.echo_ms, session.space.echo_feedback, session.space.echo_tone);
        self.master.set(&session.master);
        self.master_on = session.master.on;
        self.master_fade_in = session.master.fade_in.max(0.0) * sr;
        self.master_fade_out = session.master.fade_out.max(0.0) * sr;
        self.session = session.clone();
    }

    pub fn session(&self) -> &Session {
        &self.session
    }

    /// The song's length in frames: where the last track ends.
    pub fn length(&self) -> usize {
        self.length
    }

    pub fn latency(&self) -> usize {
        if self.master_on {
            self.master.latency()
        } else {
            0
        }
    }

    pub fn seek(&mut self, frame: usize) {
        self.pos = frame.min(self.length);
    }

    pub fn track_meter(&self, i: usize) -> TrackMeter {
        self.lanes.get(i).map(|l| TrackMeter { peak: l.meter, reduction_db: l.strip.reduction_db() }).unwrap_or_default()
    }

    pub fn master_reduction_db(&self) -> (f32, f32) {
        (self.master.comp_reduction_db(), self.master.limiter_reduction_db())
    }

    /// Loudness over the last moments, in LUFS.
    pub fn momentary_lufs(&self) -> f32 {
        -0.691 + 10.0 * self.momentary.max(1e-12).log10()
    }

    /// Fill interleaved stereo. Silent, with tails ringing out, when stopped.
    pub fn process(&mut self, out: &mut [f32]) {
        for chunk in out.chunks_mut(BLOCK * 2) {
            self.block(chunk, None);
        }
    }

    /// Like `process`, but only this track, after its chain and fader, with
    /// its share of the room and no master: a stem.
    pub fn process_stem(&mut self, out: &mut [f32], track: usize) {
        for chunk in out.chunks_mut(BLOCK * 2) {
            self.block(chunk, Some(track));
        }
    }

    fn block(&mut self, out: &mut [f32], stem: Option<usize>) {
        let frames = out.len() / 2;
        for l in &mut self.lanes {
            l.meter *= self.meter_fall;
        }
        self.peak[0] *= self.meter_fall;
        self.peak[1] *= self.meter_fall;
        for f in 0..frames {
            let pos = self.pos;
            let (mut bl, mut br, mut to_rev_l, mut to_rev_r, mut to_echo_l, mut to_echo_r) = (0.0f32, 0.0f32, 0.0f32, 0.0f32, 0.0f32, 0.0f32);
            let mut key = 0.0f32;
            if self.playing {
                let duck = self.duck_env;
                for (i, lane) in self.lanes.iter_mut().enumerate() {
                    let heard = match stem {
                        Some(s) => s == i,
                        None => lane.on,
                    };
                    // the kick still makes room for a stem even when it is not in it
                    if !(heard || (lane.key && lane.on)) || pos < lane.start {
                        continue;
                    }
                    let at = pos - lane.start;
                    let n = lane.audio.frames();
                    if at >= n {
                        continue;
                    }
                    let (l, r) = lane.audio.frame(at);
                    if self.bypass {
                        bl += l * self.bypass_gain;
                        br += r * self.bypass_gain;
                        lane.meter = lane.meter.max(l.abs().max(r.abs()));
                        continue;
                    }
                    let (l, r) = lane.strip.process(l, r);
                    let mut g = lane.gain;
                    if (at as f32) < lane.fade_in {
                        g *= s_curve(at as f32 / lane.fade_in);
                    }
                    let left = (n - at) as f32;
                    if left < lane.fade_out {
                        g *= s_curve(left / lane.fade_out);
                    }
                    if lane.key {
                        key += (l.abs() + r.abs()) * 0.5 * g;
                    }
                    if !heard {
                        continue;
                    }
                    if lane.duck > 0.0 && !lane.key {
                        g *= 1.0 - lane.duck * duck;
                    }
                    let (l, r) = (l * g * lane.pan_l, r * g * lane.pan_r);
                    lane.meter = lane.meter.max(l.abs().max(r.abs()));
                    bl += l;
                    br += r;
                    to_rev_l += l * lane.reverb;
                    to_rev_r += r * lane.reverb;
                    to_echo_l += l * lane.echo;
                    to_echo_r += r * lane.echo;
                }
                // how much room the kick asks for: fast up, slow down, full at about -12 dB
                let want = (key * 4.0).min(1.0);
                let c = if want > self.duck_env { self.duck_att } else { self.duck_rel };
                self.duck_env = want + (self.duck_env - want) * c;
                self.pos += 1;
                match self.cycle {
                    Some((a, b)) if b > a && self.pos >= b => self.pos = a,
                    // the song is over: the room rings out by itself
                    _ if self.pos >= self.length => self.playing = false,
                    _ => {}
                }
            }
            if !self.bypass {
                let (rl, rr) = self.reverb.stereo(to_rev_l, to_rev_r);
                let (el, er) = self.echo.stereo(to_echo_l, to_echo_r);
                bl += rl + el;
                br += rr + er;
            }
            if self.master_on && stem.is_none() {
                (bl, br) = self.master.process(bl, br);
                // the song's own fades, counted on what leaves the limiter
                let at = pos.saturating_sub(self.master.latency()) as f32;
                if at < self.master_fade_in {
                    let g = s_curve(at / self.master_fade_in);
                    bl *= g;
                    br *= g;
                }
                let left = self.length as f32 - at;
                if left < self.master_fade_out {
                    let g = s_curve(left / self.master_fade_out);
                    bl *= g;
                    br *= g;
                }
            }
            out[f * 2] = bl;
            out[f * 2 + 1] = br;
            self.peak[0] = self.peak[0].max(bl.abs());
            self.peak[1] = self.peak[1].max(br.abs());
            let (kl, kr) = self.k.stereo(bl, br);
            let ms = kl * kl + kr * kr;
            self.momentary = ms + (self.momentary - ms) * self.momentary_coef;
        }
    }
}

/// Constant power: the centre is as loud as a side.
pub fn pan_gains(pan: f32) -> (f32, f32) {
    let a = (pan.clamp(-1.0, 1.0) + 1.0) * std::f32::consts::FRAC_PI_4;
    (a.cos() * std::f32::consts::SQRT_2, a.sin() * std::f32::consts::SQRT_2)
}

/// What to bounce.
#[derive(Clone, Copy, PartialEq)]
pub enum What {
    /// The whole mix through the master.
    Mix,
    /// One track after its chain, with its room, without the master.
    Stem(usize),
}

/// Bounce the session offline to interleaved stereo: the song from its start
/// until the last track ends and the room has rung out.
pub fn render(session: &Session, audio: &[Arc<Audio>], sr: f32, what: What) -> Vec<f32> {
    let mut m = Mixer::new(sr);
    m.set_session(session, audio);
    m.playing = true;
    let length = m.length();
    if length == 0 {
        return Vec::new();
    }
    let latency = if what == What::Mix { m.latency() } else { 0 };
    let tail = ((session.space.decay.clamp(0.3, 8.0) + 0.5) * sr) as usize;
    let total = length + tail + latency;
    let mut out = vec![0.0f32; total * 2];
    // past the end nothing plays: the mixer falls silent by itself and the room rings
    match what {
        What::Mix => m.process(&mut out),
        What::Stem(i) => m.process_stem(&mut out, i),
    }
    out.drain(..latency * 2);
    // keep the tail only while it can be heard
    let floor = db_to_gain(-80.0);
    let mut end = out.len() / 2;
    while end > length && out[(end - 1) * 2].abs() < floor && out[(end - 1) * 2 + 1].abs() < floor {
        end -= 1;
    }
    out.truncate(end * 2);
    out
}

/// Bounce only some stretches of the song, one after another, each given a
/// moment to settle first. For measuring: quick, and close to the whole.
pub fn render_ranges(session: &Session, audio: &[Arc<Audio>], sr: f32, ranges: &[(usize, usize)], bypass: bool) -> Vec<f32> {
    let mut m = Mixer::new(sr);
    m.set_session(session, audio);
    m.playing = true;
    m.bypass = bypass;
    let warm = (0.25 * sr) as usize;
    let mut out = Vec::new();
    let mut scratch = vec![0.0f32; warm * 2];
    for (a, b) in ranges {
        let lead = warm.min(*a);
        m.seek(a - lead);
        m.playing = true;
        m.process(&mut scratch[..lead * 2]);
        let at = out.len();
        out.resize(at + (b - a) * 2, 0.0);
        m.process(&mut out[at..]);
    }
    out
}

/// The stretches to measure: the whole song when it is short, otherwise
/// evenly spaced pieces of it adding up to about a minute.
pub fn sample_ranges(length: usize, sr: f32) -> Vec<(usize, usize)> {
    let budget = (60.0 * sr) as usize;
    if length <= budget {
        return vec![(0, length)];
    }
    let piece = (5.0 * sr) as usize;
    let count = budget / piece;
    let stride = length / count;
    (0..count).map(|i| (i * stride + (stride - piece) / 2, i * stride + (stride - piece) / 2 + piece)).collect()
}

/// The peak of interleaved samples, in dB.
pub fn peak_db(samples: &[f32]) -> f32 {
    gain_to_db(samples.iter().fold(0.0f32, |a, s| a.max(s.abs())))
}

impl Track {
    /// A track for a file, with nothing done to it yet.
    pub fn named(name: &str, role: Role) -> Track {
        Track { name: name.to_string(), file: name.to_string(), role, ..Track::default() }
    }
}
