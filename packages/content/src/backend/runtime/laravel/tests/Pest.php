<?php

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

// Feature tests run against a fresh Postgres schema (migrations once, a rolled-back transaction per test).
pest()->extend(TestCase::class)->use(RefreshDatabase::class)->in('Feature');
// C3-D1 isolation cases run on the handler's own transaction: no wrapping test transaction.
pest()->extend(TestCase::class)->in('Isolation');
