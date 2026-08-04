// Deliberately minimal: the one rule that matters for this migration is
// no-undef, which catches "used a name but forgot the import" at lint time
// instead of at runtime deep in some rarely-hit UI branch.
export default [
  {
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
        console: 'readonly',
        performance: 'readonly',
        requestAnimationFrame: 'readonly',
        cancelAnimationFrame: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        Blob: 'readonly',
        URL: 'readonly',
        FileReader: 'readonly',
        Image: 'readonly',
        Audio: 'readonly',
        AudioContext: 'readonly',
        webkitAudioContext: 'readonly',
        Float64Array: 'readonly',
        alert: 'readonly',
        getComputedStyle: 'readonly',
        innerWidth: 'readonly',
        innerHeight: 'readonly',
        sessionStorage: 'readonly',
        MediaQueryList: 'readonly',
        DOMParser: 'readonly',
        // cognitive-battery minigames assign window.X = fn then call the
        // bare name from a generated onclick="" — valid at runtime (global
        // object properties are accessible unqualified) but not something
        // static analysis can see through, so declared explicitly here
        wmCheck: 'writable',
        psPick: 'writable',
        flexPick: 'writable'
      }
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': 'off'
    }
  }
];
