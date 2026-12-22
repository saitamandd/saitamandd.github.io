---
layout: page
title: research
permalink: /research/
description: Research themes in 3D vision, speech and multimodal intelligence, and autonomous systems.
nav: true
nav_order: 2
horizontal: false
---

<link rel="stylesheet" href="{{ '/assets/css/ai-research.css' | relative_url }}">

<p>My work at <a href="https://aitechlab-ml4u.site/">AITechLab · ML4U</a> explores how machines perceive scenes, process speech, and learn from their surroundings.</p>

<div class="projects">
{% assign sorted_projects = site.projects | sort: "importance" %}
<div class="row row-cols-1 row-cols-md-2">
  {% for project in sorted_projects %}
    {% include projects.liquid %}
  {% endfor %}
</div>
</div>
