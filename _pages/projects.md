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

{% assign sorted_projects = site.projects | sort: "importance" %}
<div class="project-grid">
  {% for project in sorted_projects %}
    <a class="project-card-link" href="{{ project.url | relative_url }}" aria-label="Explore {{ project.title }}">
      <article class="project-card">
        {% if project.img %}
          <img class="project-card__image" src="{{ project.img | relative_url }}" alt="">
        {% endif %}
        <p class="project-card__role">{{ project.role }}</p>
        <h2>{{ project.title }}</h2>
        <p class="project-card__description">{{ project.description }}</p>
        <ul class="project-card__methods" aria-label="Research methods">
          {% for method in project.methods %}
            <li>{{ method }}</li>
          {% endfor %}
        </ul>
        <p class="project-card__highlights"><strong>Selected work</strong><br>{{ project.highlights }}</p>
        <span class="project-card__cta">Explore research stream <span aria-hidden="true">→</span></span>
      </article>
    </a>
  {% endfor %}
</div>
