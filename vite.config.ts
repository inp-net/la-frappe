import { sveltekit } from '@sveltejs/kit/vite';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
    plugins: [sveltekit(), svelteTesting()],
    server: {
        fs: {
            allow: [path.resolve(__dirname, 'static')]
        }
    },
    test: {
        environment: 'jsdom',
        include: ['src/**/*.{test,spec}.{js,ts}']
    }
});
