import { useEffect, useRef, useState } from "react";

const vertexShader = `
  attribute vec2 position;
  void main() {
    gl_Position = vec4(position, 0.0, 1.0);
  }
`;

const fragmentShader = `
  precision highp float;
  uniform float time;
  uniform vec2 resolution;
  uniform vec2 mouse;

  #define PI 3.14159265359

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1,0)), u.x),
      mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 6; i++) {
      v += a * noise(p);
      p = p * 2.0 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  vec3 palette(float t) {
    vec3 a = vec3(0.35, 0.05, 0.55);
    vec3 b = vec3(0.45, 0.15, 0.45);
    vec3 c = vec3(0.6, 0.3, 0.8);
    vec3 d = vec3(0.0, 0.15, 0.35);
    return a + b * cos(6.28318 * (c * t + d));
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec2 p = uv * 2.0 - 1.0;
    p.x *= resolution.x / resolution.y;

    vec2 m = (mouse / resolution) * 2.0 - 1.0;
    m.x *= resolution.x / resolution.y;

    float dist = length(p - m * 0.3);

    // Wave terrain
    vec2 q = p + vec2(0.0, 0.3);
    float wave = fbm(q * 1.8 + vec2(time * 0.15, 0.0));
    wave += fbm(q * 3.5 - vec2(time * 0.08, time * 0.05)) * 0.5;

    // Terrain height field
    float terrain = wave - (p.y + 0.2) * 1.4;

    // Grid lines on the terrain
    vec2 grid = fract(q * 8.0 + vec2(time * 0.12, 0.0));
    float gridLines = min(
      smoothstep(0.95, 1.0, grid.x) + smoothstep(0.95, 1.0, grid.y),
      1.0
    );

    // Color based on terrain
    vec3 col = vec3(0.02, 0.0, 0.05);

    // Deep base terrain glow
    float t1 = smoothstep(-0.1, 0.5, terrain);
    col = mix(col, palette(wave * 0.5 + time * 0.03), t1 * 0.8);

    // Bright grid on terrain surface
    float surface = smoothstep(0.0, 0.08, terrain) * (1.0 - smoothstep(0.08, 0.25, terrain));
    col += vec3(0.6, 0.0, 1.0) * gridLines * surface * 1.5;

    // Top edge glow (horizon)
    float horizon = exp(-abs(terrain + 0.05) * 15.0);
    col += vec3(0.8, 0.2, 1.0) * horizon * 0.8;

    // Mouse interactive glow
    float mouseGlow = exp(-dist * dist * 1.5);
    col += vec3(0.3, 0.6, 1.0) * mouseGlow * 0.4;

    // Particle-like sparkles
    vec2 sp = fract(p * 25.0 + time * 0.1);
    float spark = hash(floor(p * 25.0 + time * 0.1));
    float sparkle = step(0.97, spark) * exp(-length(sp - 0.5) * 8.0);
    col += vec3(1.0, 0.8, 1.0) * sparkle * (0.5 + 0.5 * sin(time * 3.0 + spark * 10.0));

    // Sky fade
    float sky = smoothstep(0.0, -0.4, terrain);
    vec3 skyCol = mix(vec3(0.02, 0.0, 0.08), vec3(0.05, 0.0, 0.15), uv.y);
    col = mix(col, skyCol, sky * 0.6);

    // Vignette
    float vig = uv.x * uv.y * (1.0 - uv.x) * (1.0 - uv.y);
    col *= pow(vig * 16.0, 0.15);

    // Tone map
    col = pow(max(col, 0.0), vec3(0.85));

    gl_FragColor = vec4(col, 1.0);
  }
`;

function WebGLCanvas({ mousePos }) {
  const canvasRef = useRef(null);
  const glRef = useRef(null);
  const programRef = useRef(null);
  const animRef = useRef(null);
  const startRef = useRef(Date.now());

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas.getContext("webgl", { antialias: true });
    if (!gl) return;
    glRef.current = gl;

    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };

    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vertexShader));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fragmentShader));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    programRef.current = prog;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "position");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const resize = () => {
      canvas.width = canvas.offsetWidth * window.devicePixelRatio;
      canvas.height = canvas.offsetHeight * window.devicePixelRatio;
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener("resize", resize);

    const render = () => {
      const t = (Date.now() - startRef.current) / 1000;
      gl.uniform1f(gl.getUniformLocation(prog, "time"), t);
      gl.uniform2f(gl.getUniformLocation(prog, "resolution"), canvas.width, canvas.height);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      animRef.current = requestAnimationFrame(render);
    };
    render();

    return () => {
      cancelAnimationFrame(animRef.current);
      window.removeEventListener("resize", resize);
    };
  }, []);

  useEffect(() => {
    const gl = glRef.current;
    const prog = programRef.current;
    if (!gl || !prog) return;
    gl.uniform2f(gl.getUniformLocation(prog, "mouse"), mousePos.x, mousePos.y);
  }, [mousePos]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        display: "block",
      }}
    />
  );
}

function FloatingOrb({ size, x, y, delay, color }) {
  return (
    <div
      style={{
        position: "absolute",
        width: size,
        height: size,
        borderRadius: "50%",
        left: x,
        top: y,
        background: `radial-gradient(circle at 30% 30%, ${color}, transparent 70%)`,
        filter: "blur(1px)",
        animation: `float ${3 + delay}s ease-in-out infinite alternate`,
        animationDelay: `${delay}s`,
        opacity: 0.15,
        pointerEvents: "none",
      }}
    />
  );
}

function DataStream({ left, delay }) {
  const chars = "01アイウエオABCDEF∆∑∏∫";
  const cols = Array.from({ length: 12 }, (_, i) => i);

  return (
    <div
      style={{
        position: "absolute",
        left,
        top: 0,
        height: "100%",
        display: "flex",
        gap: "4px",
        opacity: 0.06,
        pointerEvents: "none",
      }}
    >
      {cols.map((i) => (
        <div
          key={i}
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "2px",
            animation: `stream ${2 + i * 0.3}s linear infinite`,
            animationDelay: `${delay + i * 0.15}s`,
          }}
        >
          {Array.from({ length: 30 }, (_, j) => (
            <span
              key={j}
              style={{
                fontSize: "10px",
                fontFamily: "monospace",
                color: "#b060ff",
                lineHeight: 1.4,
              }}
            >
              {chars[Math.floor(Math.random() * chars.length)]}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

export default function MorpheLabsHero() {
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [hovered, setHovered] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    setTimeout(() => setLoaded(true), 100);
  }, []);

  const handleMouseMove = (e) => {
    const rect = containerRef.current.getBoundingClientRect();
    setMousePos({
      x: (e.clientX - rect.left) * window.devicePixelRatio,
      y: (rect.height - (e.clientY - rect.top)) * window.devicePixelRatio,
    });
  };

  return (
    <div style={{ fontFamily: "system-ui, sans-serif", background: "#000" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700;900&family=Rajdhani:wght@300;400;600&display=swap');

        @keyframes float {
          from { transform: translateY(0px) scale(1); }
          to { transform: translateY(-20px) scale(1.05); }
        }
        @keyframes stream {
          from { transform: translateY(-100%); }
          to { transform: translateY(100vh); }
        }
        @keyframes pulse-ring {
          0% { transform: scale(0.8); opacity: 1; }
          100% { transform: scale(2.2); opacity: 0; }
        }
        @keyframes spin-slow {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes spin-reverse {
          from { transform: rotate(360deg); }
          to { transform: rotate(0deg); }
        }
        @keyframes fadeSlideUp {
          from { opacity: 0; transform: translateY(40px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes glitch {
          0%, 95%, 100% { clip-path: none; transform: translate(0); }
          96% { clip-path: polygon(0 20%, 100% 20%, 100% 25%, 0 25%); transform: translate(-3px, 0); }
          97% { clip-path: polygon(0 60%, 100% 60%, 100% 65%, 0 65%); transform: translate(3px, 0); }
          98% { clip-path: polygon(0 40%, 100% 40%, 100% 45%, 0 45%); transform: translate(-2px, 0); }
        }
        @keyframes scanline {
          from { transform: translateY(-100%); }
          to { transform: translateY(100vh); }
        }
        @keyframes borderGlow {
          0%, 100% { border-color: rgba(160, 60, 255, 0.6); box-shadow: 0 0 20px rgba(160, 60, 255, 0.3); }
          50% { border-color: rgba(80, 160, 255, 0.8); box-shadow: 0 0 30px rgba(80, 160, 255, 0.4); }
        }
        @keyframes textShimmer {
          0% { background-position: -200% center; }
          100% { background-position: 200% center; }
        }
        .btn-primary {
          transition: all 0.3s ease;
        }
        .btn-primary:hover {
          transform: translateY(-2px);
          box-shadow: 0 0 40px rgba(160, 60, 255, 0.7), 0 0 80px rgba(80, 160, 255, 0.3);
        }
        .btn-secondary {
          transition: all 0.3s ease;
        }
        .btn-secondary:hover {
          background: rgba(160, 60, 255, 0.15);
          border-color: rgba(160, 60, 255, 0.8);
        }
      `}</style>

      <div
        ref={containerRef}
        onMouseMove={handleMouseMove}
        style={{
          position: "relative",
          width: "100%",
          height: "100vh",
          minHeight: "700px",
          overflow: "hidden",
          background: "#030008",
        }}
      >
        {/* WebGL Canvas */}
        <WebGLCanvas mousePos={mousePos} />

        {/* Scanline overlay */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0,0,0,0.03) 2px, rgba(0,0,0,0.03) 4px)",
            pointerEvents: "none",
            zIndex: 1,
          }}
        />

        {/* Moving scanline */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            height: "2px",
            background: "linear-gradient(90deg, transparent, rgba(160, 60, 255, 0.3), transparent)",
            animation: "scanline 8s linear infinite",
            zIndex: 2,
            pointerEvents: "none",
          }}
        />

        {/* Data streams */}
        <DataStream left="5%" delay={0} />
        <DataStream left="90%" delay={1.5} />

        {/* Floating orbs */}
        <FloatingOrb size="300px" x="-50px" y="10%" delay={0} color="rgba(160,60,255,0.8)" />
        <FloatingOrb size="200px" x="75%" y="5%" delay={1.2} color="rgba(80,160,255,0.8)" />
        <FloatingOrb size="150px" x="60%" y="65%" delay={0.8} color="rgba(200,80,255,0.8)" />

        {/* Nav */}
        <nav
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            zIndex: 10,
            padding: "24px 40px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "linear-gradient(180deg, rgba(3,0,8,0.8) 0%, transparent 100%)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            {/* Logo mark */}
            <div style={{ position: "relative", width: "36px", height: "36px" }}>
              <div style={{
                position: "absolute",
                inset: 0,
                border: "1.5px solid rgba(160,60,255,0.6)",
                borderRadius: "6px",
                animation: "spin-slow 8s linear infinite",
              }} />
              <div style={{
                position: "absolute",
                inset: "6px",
                border: "1.5px solid rgba(80,160,255,0.5)",
                borderRadius: "3px",
                animation: "spin-reverse 6s linear infinite",
              }} />
              <div style={{
                position: "absolute",
                inset: "12px",
                background: "rgba(160,60,255,0.8)",
                borderRadius: "2px",
              }} />
            </div>
            <span style={{
              fontFamily: "'Orbitron', monospace",
              fontSize: "16px",
              fontWeight: 700,
              color: "#fff",
              letterSpacing: "0.1em",
            }}>
              MORPHE<span style={{ color: "#a03cff" }}>LABS</span>
            </span>
          </div>

          <div style={{ display: "flex", gap: "32px" }}>
            {["Network", "Research", "Deploy", "About"].map((item) => (
              <a key={item} href="#" style={{
                fontFamily: "'Rajdhani', sans-serif",
                fontSize: "14px",
                fontWeight: 600,
                color: "rgba(255,255,255,0.6)",
                textDecoration: "none",
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                transition: "color 0.2s",
              }}
              onMouseEnter={e => e.target.style.color = "#fff"}
              onMouseLeave={e => e.target.style.color = "rgba(255,255,255,0.6)"}
              >{item}</a>
            ))}
          </div>

          <button style={{
            fontFamily: "'Rajdhani', sans-serif",
            fontSize: "13px",
            fontWeight: 600,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: "#fff",
            background: "transparent",
            border: "1px solid rgba(160,60,255,0.5)",
            padding: "8px 20px",
            cursor: "pointer",
            borderRadius: "3px",
            animation: "borderGlow 3s ease-in-out infinite",
          }}>
            Connect
          </button>
        </nav>

        {/* Hero Content */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 5,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            padding: "0 24px",
          }}
        >
          {/* Status chip */}
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              background: "rgba(160, 60, 255, 0.1)",
              border: "1px solid rgba(160, 60, 255, 0.3)",
              borderRadius: "100px",
              padding: "6px 16px",
              marginBottom: "32px",
              opacity: loaded ? 1 : 0,
              animation: loaded ? "fadeSlideUp 0.8s ease forwards" : "none",
              animationDelay: "0.1s",
            }}
          >
            <div style={{
              width: "6px",
              height: "6px",
              borderRadius: "50%",
              background: "#a03cff",
              boxShadow: "0 0 8px #a03cff",
              animation: "pulse-ring 2s ease-out infinite",
            }} />
            <span style={{
              fontFamily: "'Rajdhani', sans-serif",
              fontSize: "12px",
              fontWeight: 600,
              letterSpacing: "0.15em",
              textTransform: "uppercase",
              color: "rgba(200, 140, 255, 0.9)",
            }}>
              Neural Network — Live
            </span>
          </div>

          {/* Main title */}
          <h1
            style={{
              margin: "0 0 16px",
              fontFamily: "'Orbitron', monospace",
              fontSize: "clamp(52px, 8vw, 110px)",
              fontWeight: 900,
              letterSpacing: "-0.02em",
              lineHeight: 0.95,
              color: "#fff",
              opacity: loaded ? 1 : 0,
              animation: loaded ? "fadeSlideUp 0.8s ease forwards, glitch 6s ease-in-out infinite" : "none",
              animationDelay: "0.25s, 3s",
              textShadow: "0 0 60px rgba(160, 60, 255, 0.4), 0 0 120px rgba(80, 160, 255, 0.2)",
            }}
          >
            MORPHE
          </h1>

          <h1
            style={{
              margin: "0 0 32px",
              fontFamily: "'Orbitron', monospace",
              fontSize: "clamp(52px, 8vw, 110px)",
              fontWeight: 900,
              letterSpacing: "-0.02em",
              lineHeight: 0.95,
              background: "linear-gradient(135deg, #a03cff 0%, #50a0ff 50%, #ff60c8 100%)",
              backgroundSize: "200% auto",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              backgroundClip: "text",
              opacity: loaded ? 1 : 0,
              animation: loaded ? "fadeSlideUp 0.8s ease forwards, textShimmer 4s linear infinite" : "none",
              animationDelay: "0.35s, 2s",
            }}
          >
            LABS
          </h1>

          {/* Subtitle */}
          <p
            style={{
              maxWidth: "560px",
              margin: "0 0 48px",
              fontFamily: "'Rajdhani', sans-serif",
              fontSize: "clamp(16px, 2vw, 20px)",
              fontWeight: 300,
              lineHeight: 1.6,
              letterSpacing: "0.04em",
              color: "rgba(180, 140, 220, 0.85)",
              opacity: loaded ? 1 : 0,
              animation: loaded ? "fadeSlideUp 0.8s ease forwards" : "none",
              animationDelay: "0.5s",
            }}
          >
            Decentralized intelligence through high-performance cloud arrays.
            The future of neural architecture — initialized.
          </p>

          {/* CTA Buttons */}
          <div
            style={{
              display: "flex",
              gap: "16px",
              flexWrap: "wrap",
              justifyContent: "center",
              opacity: loaded ? 1 : 0,
              animation: loaded ? "fadeSlideUp 0.8s ease forwards" : "none",
              animationDelay: "0.65s",
            }}
          >
            <button
              className="btn-primary"
              style={{
                fontFamily: "'Rajdhani', sans-serif",
                fontSize: "15px",
                fontWeight: 700,
                letterSpacing: "0.15em",
                textTransform: "uppercase",
                color: "#fff",
                background: "linear-gradient(135deg, #7020cc, #4080dd)",
                border: "none",
                padding: "16px 40px",
                cursor: "pointer",
                borderRadius: "4px",
                boxShadow: "0 0 30px rgba(112, 32, 204, 0.5)",
                display: "flex",
                alignItems: "center",
                gap: "10px",
              }}
            >
              <span style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: "rgba(255,255,255,0.8)",
                display: "inline-block",
                boxShadow: "0 0 6px rgba(255,255,255,0.8)",
              }} />
              Initialize Stream
            </button>
            <button
              className="btn-secondary"
              style={{
                fontFamily: "'Rajdhani', sans-serif",
                fontSize: "15px",
                fontWeight: 700,
                letterSpacing: "0.15em",
                textTransform: "uppercase",
                color: "rgba(200, 160, 255, 0.9)",
                background: "transparent",
                border: "1px solid rgba(160, 60, 255, 0.35)",
                padding: "16px 40px",
                cursor: "pointer",
                borderRadius: "4px",
              }}
            >
              View Research
            </button>
          </div>

          {/* Stats row */}
          <div
            style={{
              display: "flex",
              gap: "48px",
              marginTop: "72px",
              opacity: loaded ? 1 : 0,
              animation: loaded ? "fadeSlideUp 0.8s ease forwards" : "none",
              animationDelay: "0.8s",
            }}
          >
            {[
              { val: "2.4B+", label: "Parameters" },
              { val: "99.7%", label: "Uptime" },
              { val: "14ms", label: "Latency" },
            ].map(({ val, label }) => (
              <div key={label} style={{ textAlign: "center" }}>
                <div style={{
                  fontFamily: "'Orbitron', monospace",
                  fontSize: "24px",
                  fontWeight: 700,
                  color: "#fff",
                  marginBottom: "4px",
                }}>
                  {val}
                </div>
                <div style={{
                  fontFamily: "'Rajdhani', sans-serif",
                  fontSize: "12px",
                  fontWeight: 600,
                  letterSpacing: "0.15em",
                  textTransform: "uppercase",
                  color: "rgba(160, 120, 200, 0.7)",
                }}>
                  {label}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Central Orb visual */}
        <div
          style={{
            position: "absolute",
            top: "50%",
            right: "8%",
            transform: "translateY(-50%)",
            width: "280px",
            height: "280px",
            zIndex: 4,
            opacity: loaded ? 0.9 : 0,
            transition: "opacity 1.5s ease 1s",
          }}
        >
          {/* Pulsing rings */}
          {[0, 1, 2].map(i => (
            <div key={i} style={{
              position: "absolute",
              inset: `${i * -20}px`,
              borderRadius: "50%",
              border: `1px solid rgba(80, 160, 255, ${0.3 - i * 0.08})`,
              animation: `pulse-ring ${3 + i}s ease-out infinite`,
              animationDelay: `${i * 0.8}s`,
            }} />
          ))}

          {/* Outer ring */}
          <div style={{
            position: "absolute",
            inset: 0,
            borderRadius: "50%",
            border: "1px solid rgba(80, 160, 255, 0.4)",
            animation: "spin-slow 12s linear infinite",
          }}>
            {[0, 90, 180, 270].map(deg => (
              <div key={deg} style={{
                position: "absolute",
                top: "50%",
                left: "50%",
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: "#50a0ff",
                boxShadow: "0 0 10px #50a0ff",
                transform: `rotate(${deg}deg) translate(139px, -50%)`,
              }} />
            ))}
          </div>

          {/* Inner ring */}
          <div style={{
            position: "absolute",
            inset: "30px",
            borderRadius: "50%",
            border: "1px solid rgba(160, 60, 255, 0.5)",
            animation: "spin-reverse 8s linear infinite",
          }}>
            {[45, 135, 225, 315].map(deg => (
              <div key={deg} style={{
                position: "absolute",
                top: "50%",
                left: "50%",
                width: "5px",
                height: "5px",
                borderRadius: "50%",
                background: "#a03cff",
                boxShadow: "0 0 8px #a03cff",
                transform: `rotate(${deg}deg) translate(109px, -50%)`,
              }} />
            ))}
          </div>

          {/* Core sphere */}
          <div style={{
            position: "absolute",
            inset: "70px",
            borderRadius: "50%",
            background: "radial-gradient(circle at 35% 30%, rgba(120, 200, 255, 0.9), rgba(80, 60, 200, 0.6) 50%, rgba(20, 0, 60, 0.8))",
            boxShadow: "0 0 60px rgba(80, 160, 255, 0.6), inset 0 0 40px rgba(0, 0, 80, 0.5)",
          }}>
            {/* Inner glow */}
            <div style={{
              position: "absolute",
              inset: "20%",
              borderRadius: "50%",
              background: "radial-gradient(circle, rgba(180, 230, 255, 0.9), transparent 60%)",
            }} />
          </div>
        </div>

        {/* Bottom gradient */}
        <div style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: "120px",
          background: "linear-gradient(0deg, rgba(3,0,8,0.95) 0%, transparent 100%)",
          zIndex: 6,
          pointerEvents: "none",
        }} />

        {/* Corner decorations */}
        {[
          { top: "20px", left: "20px", borderTop: true, borderLeft: true },
          { top: "20px", right: "20px", borderTop: true, borderRight: true },
          { bottom: "20px", left: "20px", borderBottom: true, borderLeft: true },
          { bottom: "20px", right: "20px", borderBottom: true, borderRight: true },
        ].map((corner, i) => (
          <div key={i} style={{
            position: "absolute",
            width: "24px",
            height: "24px",
            zIndex: 8,
            ...corner,
            borderTop: corner.borderTop ? "1.5px solid rgba(160,60,255,0.4)" : "none",
            borderBottom: corner.borderBottom ? "1.5px solid rgba(160,60,255,0.4)" : "none",
            borderLeft: corner.borderLeft ? "1.5px solid rgba(160,60,255,0.4)" : "none",
            borderRight: corner.borderRight ? "1.5px solid rgba(160,60,255,0.4)" : "none",
          }} />
        ))}
      </div>
    </div>
  );
}
