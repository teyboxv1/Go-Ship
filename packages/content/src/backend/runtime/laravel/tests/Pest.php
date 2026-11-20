<?php

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

// Feature tests run against a fresh Postgres schema (migrations once, a rolled-back transaction per test).
pest()->extend(TestCase::class)->use(RefreshDatabase::class)->in('Feature');
