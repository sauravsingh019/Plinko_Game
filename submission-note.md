# Plinko Lab Submission Notes

## Key Design Decisions & Architecture

The primary goal of this implementation was to deliver a reliable, transparent, and self-contained Plinko application while maintaining zero external runtime dependencies. To achieve this, the project was built using a lightweight architecture consisting of vanilla HTML, CSS, and modular JavaScript on the frontend, backed by a Node.js HTTP server.

### Architectural Decisions

1. **Unified Single-Page Experience**

   The application is structured as a single-page dashboard where gameplay, fairness controls, event logs, and round history are available within a tabbed interface. The public verifier is integrated directly into the main application through a modal workflow, allowing users to verify rounds without navigating away from the game.

2. **Dependency-Free Audio System**

   Rather than relying on external audio assets or third-party libraries, sound effects are generated dynamically using the Web Audio API. This approach keeps the application lightweight while providing responsive audio feedback during gameplay.

3. **Enhanced User Experience**

   Several optional features were added to improve usability and engagement, including:

   * Multiple risk profiles (Low, Medium, High)
   * Adjustable drop-speed controls
   * Quick-bet shortcuts (½, 2×, Max)
   * Round-history export to CSV
   * Keyboard shortcuts and debugging overlays
   * Responsive canvas rendering and visual effects

These additions were implemented without affecting the deterministic game logic or fairness guarantees.

## AI Assistance

AI-assisted tools were used throughout development to accelerate implementation and reduce boilerplate work. They were primarily helpful for:

* Initial project scaffolding and server setup
* Drafting UI structure and component layouts
* Prototyping animation behavior and visual effects
* Assisting with verifier workflow implementation
* Generating and refining utility functions

However, all fairness-critical systems were designed, reviewed, and validated manually. This includes:

* Commit-reveal fairness implementation
* Deterministic replay generation
* xorshift32 PRNG integration
* Seed handling and verification logic
* Round lifecycle management
* Reference-vector compatibility testing

Maintaining direct control over these components ensured that outcomes remain deterministic, reproducible, and fully auditable while matching the assignment's fairness requirements.
