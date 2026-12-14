<?php

namespace App\GoShip;

use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;

/**
 * The request of one contract operation (the route's `operation` default). Sign-in, server-only
 * and role checks run first; then creates and updates accept only the operation's inputs
 * (unknown fields are refused, so nobody can send a status, price or owner).
 */
class OperationRequest extends FormRequest
{
    private ?Viewer $viewerCache = null;

    /** @return array<string, mixed> */
    public function operation(): array
    {
        return Contract::operation((string) ($this->route()?->defaults['operation'] ?? ''));
    }

    /** Before sign-in and validation: the database must be at this contract's revision. */
    protected function prepareForValidation(): void
    {
        Contract::ensureDatabaseRevision();
    }

    public function viewer(): Viewer
    {
        return $this->viewerCache ??= Viewer::from($this->user('sanctum'));
    }

    public function authorize(): bool
    {
        $op = $this->operation();
        $viewer = $this->viewer();
        if ($op['exposure'] === 'internal') {
            $secret = (string) config('goship.internal_secret');
            if ($secret === '' || ! hash_equals($secret, (string) $this->header('X-Internal-Secret'))) {
                throw new HttpError(403, 'not_allowed', 'Server only.');
            }
        } elseif ($op['exposure'] === 'authenticated' && $viewer->id === null) {
            throw new HttpError(401, 'sign_in', 'Sign in first.');
        }
        if (! Access::hasOperationRole($op, $viewer)) {
            throw new HttpError(403, 'not_allowed', 'Only '.implode(' or ', $op['roles']).' can do this.');
        }
        // V1: never runs without the critical rules its own code must enforce (Rules/<Operation>Rule.php).
        $requires = $op['requires'] ?? [];
        if ($requires !== [] && in_array($op['id'], RuleRunner::pending(), true)) {
            throw new HttpError(501, 'needs_implementation', 'This action is not available yet: its rules ('.implode(', ', $requires).') are not implemented.');
        }

        return true;
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        $op = $this->operation();

        return $this->validates($op) ? Validation::rules(Contract::entity($op['entity']), $op) : [];
    }

    public function withValidator(Validator $validator): void
    {
        $op = $this->operation();
        if (! $this->validates($op)) {
            return;
        }
        $allowed = [...array_column($op['inputs'], 'key'), ...array_column($op['nested'] ?? [], 'key')];
        $validator->after(function (Validator $v) use ($allowed, $op): void {
            foreach (array_keys($this->all()) as $key) {
                if (! in_array($key, $allowed, true)) {
                    $v->errors()->add((string) $key, 'This field is not allowed.');
                }
            }
            foreach ($op['nested'] ?? [] as $n) {
                $sent = $this->input($n['key']);
                $items = $n['link'] === 'child' ? (is_array($sent) ? $sent : []) : [$sent];
                $keys = array_column($n['inputs'], 'key');
                foreach ($items as $i => $item) {
                    foreach (is_array($item) ? array_keys($item) : [] as $k) {
                        if (! in_array($k, $keys, true)) {
                            $v->errors()->add($n['key'].'.'.$i.'.'.$k, 'This field is not allowed.');
                        }
                    }
                }
            }
        });
    }

    protected function failedValidation(Validator $validator)
    {
        throw new HttpResponseException(response()->json([
            'code' => 'invalid_input',
            'message' => 'Some fields are missing or not allowed.',
            'issues' => $validator->errors(),
        ], 422));
    }

    /** @param array<string, mixed> $op */
    private function validates(array $op): bool
    {
        return $op['kind'] === 'create' || $op['kind'] === 'update';
    }
}
