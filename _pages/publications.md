---
layout: page
permalink: /publications/
title: publications
description: Complete publication archive in computer vision, speech processing, and machine learning.
nav: true
nav_order: 1
---

<link rel="stylesheet" href="{{ '/assets/css/ai-research.css' | relative_url }}">

<p>Browse the complete archive below, including journal articles, conference papers, book chapters, and preprints. For project highlights, visit the <a href="https://aitechlab-ml4u.site/researches/">AITechLab research library</a>.</p>

<div class="publication-filters" data-publication-filters></div>

<div class="publication-pagination" data-publication-pagination></div>

<div class="publications" id="publication-results" data-publication-archive data-page-size="10">
{% bibliography %}
</div>

<div class="publication-pagination" data-publication-pagination></div>

<script defer src="{{ '/assets/js/publication-pagination.js' | relative_url }}"></script>
