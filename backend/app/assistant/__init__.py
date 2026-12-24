"""AI Scouting Assistant: grounded scouting reports from the analytics services.

Two modes share the same data tools and report format:
  * claude   - Claude calls the tools, then writes the report (needs Anthropic credentials).
  * template - a deterministic report built from the same tool output; nothing leaves the machine.
Every report is checked number by number against the tool output it was built from.
"""
