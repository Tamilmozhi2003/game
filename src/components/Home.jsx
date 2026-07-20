import React, { useEffect, useRef, useState, useCallback } from 'react';
import '../assets/style/style.css';

// ═══════════════════════════════════════════════════════════
//  STICK HERO CLONE
//  • Press & hold to grow stick
//  • Release to drop it
//  • Walk across
//  • Perfect zone for double points
// ═══════════════════════════════════════════════════════════

const NS = 'http://www.w3.org/2000/svg';
const VH = 675;
const GROUND_Y = 500;        // Y coordinate for top of pillars
const CHAR_W = 24;
const CHAR_H = 24;
const STICK_WIDTH = 5;

// Speeds
const GROW_SPEED = 450;      // pixels per second
const FALL_SPEED = 250;      // degrees per second
const WALK_SPEED = 350;      // pixels per second
const SCROLL_SPEED = 500;    // pixels per second
const GRAVITY = 1500;        // pixels per second squared
const CHAR_OFFSET = 12;      // distance from right edge to center of character

const PHASES = {
    WAITING: 0,
    GROWING: 1,
    FALLING: 2,
    WALKING: 3,
    TRANSITION: 4,
    DEAD: 5,
};

export default function Home() {
    /* ──────────────────────────────────────────
       React state (for UI re-renders only)
    ────────────────────────────────────────── */
    const [screen, setScreen] = useState('start'); // 'start', 'playing', 'gameover'
    const [score, setScore] = useState(0);
    const [showHint, setShowHint] = useState(true);
    const [logicalVW, setLogicalVW] = useState(1200);

    useEffect(() => {
        const handleResize = () => {
            setLogicalVW(675 * (window.innerWidth / window.innerHeight));
        };
        handleResize(); // set initially
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    /* ──────────────────────────────────────────
       SVG element refs (imperative manipulation)
    ────────────────────────────────────────── */
    const svgRef = useRef(null);
    const worldRef = useRef(null);
    const pillarsGroupRef = useRef(null);
    const characterRef = useRef(null);
    const stickRef = useRef(null);
    const perfectTextRef = useRef(null);

    // Background layers
    const bgHillsRef = useRef(null);
    const midHillsRef = useRef(null);
    const fgHillsRef = useRef(null);
    const cloudsRef = useRef(null);
    const birdsRef = useRef(null);
    const sunRef = useRef(null);

    /* ──────────────────────────────────────────
       Mutable game state (no re-render needed)
    ────────────────────────────────────────── */
    const S = useRef({
        phase: PHASES.WAITING,
        score: 0,
        pillars: [],
        currentIdx: 0,
        pastSticks: [],
        stick: { length: 0, angle: 0, active: false },
        char: { x: 0, y: GROUND_Y, vx: 0, vy: 0 },
        cameraX: 0,
        targetCameraX: 0,
        targetWalkX: 0,
        success: false,
        perfect: false,
        lastTs: 0,
        perfectAnimTime: 0,
        walkTime: 0, // For leg animation
    });

    const rafId = useRef(null);

    /* ════════════════════════════════════════
       HELPERS & GENERATION
    ════════════════════════════════════════ */

    const generatePillar = (startX) => {
        // Generate width and gap (narrower for multiple on screen)
        const width = 30 + Math.random() * 50;
        const perfectW = 8;
        const perfectX = startX + width / 2 - perfectW / 2;
        return { x: startX, w: width, perfectX, perfectW };
    };

    const initGame = useCallback(() => {
        const s = S.current;

        // First pillar
        const p0 = { x: 0, w: 60, perfectX: 26, perfectW: 8 };

        s.pillars = [p0];
        // Pre-generate several upcoming pillars so they are visible on screen
        for (let i = 0; i < 6; i++) {
            const last = s.pillars[s.pillars.length - 1];
            const gap = 40 + Math.random() * 100;
            s.pillars.push(generatePillar(last.x + last.w + gap));
        }
        s.pastSticks = [];
        s.currentIdx = 0;
        s.score = 0;
        s.phase = PHASES.WAITING;
        s.stick = { length: 0, angle: 0, active: false };

        // Adjust starting camera based on current aspect ratio so it scales perfectly on mobile
        const currentVW = 675 * (window.innerWidth / window.innerHeight);
        s.cameraX = -(currentVW * 0.25);

        // Character starts at the right edge of the first pillar
        s.char = { x: p0.w - CHAR_OFFSET, y: GROUND_Y, vx: 0, vy: 0 };

        setScore(0);
        setScreen('playing');
        if (score === 0) setShowHint(true);

        renderAll();

        s.lastTs = performance.now();
        if (rafId.current) cancelAnimationFrame(rafId.current);
        rafId.current = requestAnimationFrame(loop);
    }, []);

    const getPillarColor = (idx) => {
        return '#111111'; // Simple black pillars
    };

    /* ════════════════════════════════════════
       RENDERING
    ════════════════════════════════════════ */
    const renderAll = useCallback(() => {
        const s = S.current;

        // Render pillars
        if (pillarsGroupRef.current) {
            pillarsGroupRef.current.innerHTML = '';

            // Render past sticks
            s.pastSticks.forEach((st) => {
                const rect = document.createElementNS(NS, 'rect');
                rect.setAttribute('x', st.x);
                rect.setAttribute('y', GROUND_Y);
                rect.setAttribute('width', st.length);
                rect.setAttribute('height', STICK_WIDTH);
                rect.setAttribute('fill', '#000000');
                pillarsGroupRef.current.appendChild(rect);
            });

            s.pillars.forEach((p) => {
                // Main pillar
                const rect = document.createElementNS(NS, 'rect');
                rect.setAttribute('x', p.x);
                rect.setAttribute('y', GROUND_Y);
                rect.setAttribute('width', p.w);
                rect.setAttribute('height', VH - GROUND_Y);
                rect.setAttribute('fill', '#000000');
                pillarsGroupRef.current.appendChild(rect);

                // Perfect zone
                const pz = document.createElementNS(NS, 'rect');
                pz.setAttribute('x', p.perfectX);
                pz.setAttribute('y', GROUND_Y);
                pz.setAttribute('width', p.perfectW);
                pz.setAttribute('height', 8);
                pz.setAttribute('fill', '#ef4444');
                pillarsGroupRef.current.appendChild(pz);
            });
        }

        renderDynamic();
    }, []);

    const renderDynamic = useCallback(() => {
        const s = S.current;

        // Move world
        if (worldRef.current) {
            worldRef.current.setAttribute('transform', `translate(${-s.cameraX}, 0)`);
        }

        // Parallax Backgrounds
        if (sunRef.current) {
            sunRef.current.setAttribute('transform', `translate(${-(s.cameraX * 0.02) % 2000}, 0)`);
        }
        if (cloudsRef.current) {
            cloudsRef.current.setAttribute('transform', `translate(${-(s.cameraX * 0.05) % 2000}, 0)`);
        }
        if (birdsRef.current) {
            birdsRef.current.setAttribute('transform', `translate(${-(s.cameraX * 0.08) % 2000}, 0)`);
        }
        if (bgHillsRef.current) {
            bgHillsRef.current.setAttribute('transform', `translate(${-(s.cameraX * 0.1) % 1600}, 0)`);
        }
        if (midHillsRef.current) {
            midHillsRef.current.setAttribute('transform', `translate(${-(s.cameraX * 0.3) % 1500}, 0)`);
        }
        if (fgHillsRef.current) {
            fgHillsRef.current.setAttribute('transform', `translate(${-(s.cameraX * 0.6) % 1450}, 0)`);
        }

        // Update Stick
        if (stickRef.current) {
            if (s.stick.active || s.stick.length > 0) {
                stickRef.current.setAttribute('display', 'block');
                const currPillar = s.pillars[s.currentIdx];
                const sx = currPillar.x + currPillar.w; // Attached to right edge
                const sy = GROUND_Y;

                stickRef.current.setAttribute('x', sx - STICK_WIDTH); // Grow upwards
                stickRef.current.setAttribute('y', sy - s.stick.length);
                stickRef.current.setAttribute('width', STICK_WIDTH);
                stickRef.current.setAttribute('height', s.stick.length);

                // Rotate around bottom-right corner of the stick
                stickRef.current.setAttribute('transform', `rotate(${s.stick.angle}, ${sx}, ${sy})`);
            } else {
                stickRef.current.setAttribute('display', 'none');
            }
        }

        // Update Character
        if (characterRef.current) {
            characterRef.current.setAttribute('transform', `translate(${s.char.x}, ${s.char.y})`);

            // Simple walk animation logic (wobble)
            const isWalking = s.phase === PHASES.WALKING || s.phase === PHASES.TRANSITION;
            const wobble = isWalking ? Math.sin(s.walkTime * 15) * 5 : 0;

            const charGroup = characterRef.current.querySelector('#char-sprite');
            if (charGroup) {
                charGroup.setAttribute('transform', `translate(0, ${-CHAR_H + Math.abs(wobble / 2)}) rotate(${wobble}, 0, ${CHAR_H / 2})`);
            }
        }

        // Perfect popup
        if (perfectTextRef.current) {
            if (s.perfectAnimTime > 0) {
                const currPillar = s.pillars[s.currentIdx];
                // The text appears near the character
                const px = s.char.x;
                const py = s.char.y - 40 - (1 - s.perfectAnimTime) * 20;

                perfectTextRef.current.setAttribute('x', px);
                perfectTextRef.current.setAttribute('y', py);
                perfectTextRef.current.setAttribute('opacity', s.perfectAnimTime);
                perfectTextRef.current.setAttribute('display', 'block');
            } else {
                perfectTextRef.current.setAttribute('display', 'none');
            }
        }

    }, []);


    /* ════════════════════════════════════════
       MAIN LOOP
    ════════════════════════════════════════ */
    const loop = useCallback((ts) => {
        const s = S.current;
        if (s.phase === PHASES.DEAD && s.char.y > VH + 100) {
            // End loop when fallen completely
            setScreen('gameover');
            return;
        }

        const dt = Math.min((ts - s.lastTs) / 1000, 0.05);
        s.lastTs = ts;

        switch (s.phase) {
            case PHASES.GROWING:
                s.stick.length += GROW_SPEED * dt;
                break;

            case PHASES.FALLING:
                s.stick.angle += FALL_SPEED * dt;
                if (s.stick.angle >= 90) {
                    s.stick.angle = 90;

                    // Determine success
                    const currPillar = s.pillars[s.currentIdx];
                    const nextPillar = s.pillars[s.currentIdx + 1];
                    const tipX = currPillar.x + currPillar.w + s.stick.length;

                    if (tipX >= nextPillar.x && tipX <= nextPillar.x + nextPillar.w) {
                        // Success
                        s.success = true;
                        s.targetWalkX = nextPillar.x + nextPillar.w - CHAR_OFFSET;

                        // Check perfect
                        if (tipX >= nextPillar.perfectX && tipX <= nextPillar.perfectX + nextPillar.perfectW) {
                            s.perfect = true;
                            s.perfectAnimTime = 1.0;
                            s.score += 2;
                        } else {
                            s.perfect = false;
                            s.score += 1;
                        }
                    } else {
                        // Fail
                        s.success = false;
                        s.targetWalkX = tipX; // Walk to end of stick
                    }

                    s.phase = PHASES.WALKING;
                }
                break;

            case PHASES.WALKING:
                s.walkTime += dt;
                s.char.x += WALK_SPEED * dt;
                if (s.char.x >= s.targetWalkX) {
                    s.char.x = s.targetWalkX;

                    if (s.success) {
                        setScore(s.score);
                        // Prepare transition
                        const nextPillar = s.pillars[s.currentIdx + 1];
                        const currPillar = s.pillars[s.currentIdx];

                        // Shift camera exactly by the gap distance so character maintains screen position
                        s.targetCameraX = s.cameraX + (nextPillar.x - currPillar.x);

                        // Spawn next pillar at the very end to keep ahead
                        const lastPillar = s.pillars[s.pillars.length - 1];
                        const gap = 40 + Math.random() * 100;
                        s.pillars.push(generatePillar(lastPillar.x + lastPillar.w + gap));
                        renderAll(); // Re-render pillars group

                        s.phase = PHASES.TRANSITION;
                    } else {
                        // Fall
                        s.phase = PHASES.DEAD;
                        s.char.vy = 0;
                        // The stick drops down as well
                    }
                }
                break;

            case PHASES.TRANSITION:
                s.walkTime += dt;
                s.cameraX += SCROLL_SPEED * dt;
                if (s.cameraX >= s.targetCameraX) {
                    s.cameraX = s.targetCameraX;
                    const currPillar = s.pillars[s.currentIdx];
                    s.pastSticks.push({
                        x: currPillar.x + currPillar.w,
                        length: s.stick.length
                    });
                    s.currentIdx++;
                    s.stick = { length: 0, angle: 0, active: false };
                    s.phase = PHASES.WAITING;
                }
                break;

            case PHASES.DEAD:
                s.char.vy += GRAVITY * dt;
                s.char.y += s.char.vy * dt;
                // Rotate stick down if it was too short/long
                if (s.stick.angle < 180) {
                    s.stick.angle += FALL_SPEED * 1.5 * dt;
                }
                break;
        }

        // Perfect animation fade
        if (s.perfectAnimTime > 0) {
            s.perfectAnimTime -= dt * 1.5;
        }

        renderDynamic();
        rafId.current = requestAnimationFrame(loop);
    }, [renderAll]);

    /* ════════════════════════════════════════
       INPUT HANDLING
    ════════════════════════════════════════ */
    const handlePointerDown = () => {
        const s = S.current;
        if (s.phase === PHASES.WAITING) {
            s.phase = PHASES.GROWING;
            s.stick.active = true;
            s.stick.length = 0;
            s.stick.angle = 0;
            setShowHint(false);
        }
    };

    const handlePointerUp = () => {
        const s = S.current;
        if (s.phase === PHASES.GROWING) {
            s.phase = PHASES.FALLING;
        }
    };

    // Clean up
    useEffect(() => {
        return () => { if (rafId.current) cancelAnimationFrame(rafId.current); };
    }, []);

    /* ════════════════════════════════════════
       RENDER
    ════════════════════════════════════════ */
    return (
        <div
            className="game-root"
            onPointerDown={(e) => {
                if (e.target.closest('.overlay-btn')) return;
                handlePointerDown();
            }}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            onContextMenu={(e) => e.preventDefault()}
        >
            <div className="game-frame">
                <svg
                    ref={svgRef}
                    className="game-svg"
                    viewBox={`0 0 ${logicalVW} 675`}
                    preserveAspectRatio="xMidYMid slice"
                    xmlns="http://www.w3.org/2000/svg"
                >
                    <defs>
                        <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#3A8DFF" />
                            <stop offset="100%" stopColor="#8EE4FF" />
                        </linearGradient>
                        <radialGradient id="sunGlow" cx="50%" cy="50%" r="50%">
                            <stop offset="0%" stopColor="#FFF7D6" stopOpacity="1" />
                            <stop offset="30%" stopColor="#FFD700" stopOpacity="0.8" />
                            <stop offset="100%" stopColor="#FFD700" stopOpacity="0" />
                        </radialGradient>
                    </defs>

                    {/* Background */}
                    <rect x="0" y="0" width="100%" height="100%" fill="url(#skyGrad)" />
                    
                    {/* Sun */}
                    <g ref={sunRef}>
                        <circle cx="850" cy="220" r="140" fill="url(#sunGlow)" />
                        <circle cx="850" cy="220" r="40" fill="#FFFFFF" opacity="0.9" />
                    </g>

                    {/* Professional Fluffy Clouds */}
                    <g ref={cloudsRef} fill="#FFFFFF">
                        <g opacity="0.9">
                            <circle cx="200" cy="150" r="35" />
                            <circle cx="240" cy="120" r="50" />
                            <circle cx="290" cy="140" r="40" />
                            <rect x="180" y="140" width="130" height="40" rx="20" />
                        </g>
                        <g opacity="0.6" transform="translate(450, 40) scale(0.7)">
                            <circle cx="200" cy="150" r="35" />
                            <circle cx="240" cy="120" r="50" />
                            <circle cx="290" cy="140" r="40" />
                            <rect x="180" y="140" width="130" height="40" rx="20" />
                        </g>
                        <g opacity="0.8" transform="translate(850, -20) scale(0.85)">
                            <circle cx="200" cy="150" r="35" />
                            <circle cx="240" cy="120" r="50" />
                            <circle cx="290" cy="140" r="40" />
                            <rect x="180" y="140" width="130" height="40" rx="20" />
                        </g>
                        <g opacity="0.5" transform="translate(1300, 60) scale(0.6)">
                            <circle cx="200" cy="150" r="35" />
                            <circle cx="240" cy="120" r="50" />
                            <circle cx="290" cy="140" r="40" />
                            <rect x="180" y="140" width="130" height="40" rx="20" />
                        </g>
                        <g opacity="0.7" transform="translate(1700, 10) scale(0.9)">
                            <circle cx="200" cy="150" r="35" />
                            <circle cx="240" cy="120" r="50" />
                            <circle cx="290" cy="140" r="40" />
                            <rect x="180" y="140" width="130" height="40" rx="20" />
                        </g>
                    </g>

                    {/* Smooth Vector Birds */}
                    <g ref={birdsRef} fill="none" stroke="#2c3e50" strokeLinecap="round">
                        {/* Flock 1 */}
                        <path d="M 400 200 Q 415 185 430 200 Q 445 185 460 200" strokeWidth="4" />
                        <path d="M 470 170 Q 480 160 490 170 Q 500 160 510 170" strokeWidth="3" />
                        <path d="M 360 180 Q 370 170 380 180 Q 390 170 400 180" strokeWidth="3" />
                        {/* Flock 2 */}
                        <path d="M 1000 150 Q 1010 135 1020 150 Q 1030 135 1040 150" strokeWidth="3" />
                        <path d="M 1045 130 Q 1052 120 1060 130 Q 1067 120 1075 130" strokeWidth="2.5" />
                        {/* Flock 3 */}
                        <path d="M 1600 190 Q 1612 175 1625 190 Q 1637 175 1650 190" strokeWidth="3.5" />
                    </g>

                    {/* Parallax Hills & Trees */}
                    <g ref={bgHillsRef}>
                        <path d="M-200,600 Q0,500 200,530 T600,510 T1000,540 T1400,500 L1400,675 L-200,675Z" fill="#a4c688" />
                        <path d="M0,520 L-6,540 L6,540 Z M300,522 L294,542 L306,542 Z M600,510 L594,530 L606,530 Z M900,530 L894,550 L906,550 Z M1200,515 L1194,535 L1206,535 Z" fill="#8cb95b" transform="translate(0, -5)" />
                    </g>
                    <g ref={midHillsRef}>
                        <path d="M-200,620 Q50,550 250,570 T650,540 T1050,580 T1450,550 L1450,675 L-200,675Z" fill="#8cb95b" />
                        <path d="M100,560 L92,585 L108,585 Z M450,555 L442,580 L458,580 Z M850,565 L842,590 L858,590 Z M1300,550 L1292,575 L1308,575 Z" fill="#7ba64f" transform="translate(0, -8)" />
                    </g>
                    <g ref={fgHillsRef}>
                        <path d="M-200,640 Q100,590 300,600 T700,580 T1100,610 T1500,590 L1500,675 L-200,675Z" fill="#7ba64f" />
                    </g>

                    <g ref={worldRef}>
                        {/* Pillars will be injected here */}
                        <g ref={pillarsGroupRef}></g>

                        {/* The Stick */}
                        <rect
                            ref={stickRef}
                            fill="#000000"
                            display="none"
                        // The x, y, width, height are set dynamically
                        />

                        {/* The Character (Stick Ninja) */}
                        <g ref={characterRef}>
                            <g id="char-sprite">
                                {/* Ninja Body */}
                                <rect x="-8" y="0" width="16" height="18" fill="#000000" rx="3" />
                                {/* Head */}
                                <rect x="-8" y="-12" width="16" height="12" fill="#000000" rx="2" />
                                {/* Red Headband */}
                                <rect x="-9" y="-9" width="18" height="4" fill="#ef4444" />
                                {/* Headband tail */}
                                <path d="M-9,-7 Q-15,-5 -14,-10 Q-10,-8 -9,-7Z" fill="#ef4444" />
                                {/* Eye */}
                                <circle cx="2" cy="-7" r="1.5" fill="#ffffff" />
                                {/* Legs (just simple lines, can animate later) */}
                                <line x1="-3" y1="18" x2="-3" y2="24" stroke="#000000" strokeWidth="3" strokeLinecap="round" />
                                <line x1="3" y1="18" x2="3" y2="24" stroke="#000000" strokeWidth="3" strokeLinecap="round" />
                            </g>
                        </g>

                        {/* Perfect text popup */}
                        <text
                            ref={perfectTextRef}
                            fontSize="24"
                            fontWeight="900"
                            fill="#000000"
                            textAnchor="middle"
                            display="none"
                            fontFamily="monospace"
                        >
                            PERFECT
                        </text>
                    </g>
                </svg>

                {/* ── UI OVERLAYS ── */}

                {/* Score Display (always visible while playing) */}
                {screen === 'playing' && (
                    <div className="hud-score">
                        {score}
                    </div>
                )}

                {/* Hint Text */}
                {showHint && screen === 'playing' && (
                    <div className="hint-overlay">
                        Create the perfect bridge to reach the <br />next platform.
                    </div>
                )}

                {/* Start Screen */}
                {screen === 'start' && (
                    <div className="overlay-screen start-screen">
                        <div className="title">PLAY STICKY</div>
                        <button className="overlay-btn play-btn" onClick={initGame}>
                            START
                        </button>
                    </div>
                )}

                {/* Game Over Screen */}
                {screen === 'gameover' && (
                    <div className="overlay-screen dead-screen">
                        <div className="game-over-content">
                            <div className="score-board">
                                <div className="score-label">SCORE</div>
                                <div className="score-value">{score}</div>
                            </div>
                            <button className="overlay-btn play-btn" onClick={initGame}>
                                TRY AGAIN
                            </button>
                        </div>
                    </div>
                )}

            </div>
        </div>
    );
}
