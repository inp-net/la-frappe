<script lang="ts">
    import { Flex, Stack, TextInput, Select } from 'azucar-ui';
    import { Search } from '@lucide/svelte';
    import type { FileData } from '#lib/types/types.ts';
    import type { Snippet } from 'svelte';
    import File from '#lib/components/File.svelte';
    import FileListNavigation from '#lib/components/FileListNavigation.svelte';

    interface Props {
        files: FileData[];
        metadatas?: ((f: FileData) => string)[];
        options?: string[];
        option?: string;
        showPerPage?: number;
        getUrl: (file: FileData) => string;
        children?: Snippet;
        // Custom filter function defined by the parent (total flexibility)
        filter?: (file: FileData, searchValue: string, option?: string) => boolean;
    }

    let {
        files,
        metadatas = [],
        options = [],
        option = $bindable('Tous'),
        showPerPage = 18,
        getUrl,
        children,
        filter
    }: Props = $props();

    let searchValue: string = $state('');

    // Filters
    let filteredFiles = $derived(
        files.filter(file => {
            if (filter) {
                return filter(file, searchValue, option);
            }
            const query = searchValue.toLowerCase().trim();
            if (!query) return true;
            return file.name.toLowerCase().includes(query) || (file.author || '').toLowerCase().includes(query);
        })
    );

    // Pagination
    $effect(() => {
        void searchValue;
        void option;
        page = 0;
    });

    let page: number = $state(0);
    let maxPage: number = $derived(Math.max(0, Math.ceil(filteredFiles.length / showPerPage) - 1));

    let pageFiles = $derived(filteredFiles.slice(page * showPerPage, (page + 1) * showPerPage));
</script>

<!--
    composant abstrait pour afficher une liste de fichiers / dossiers.
-->

<Stack gap="lg" style="width: 100%;">
    <Flex align="center" justify="center" wrap gap="md" style="flex-wrap: wrap-reverse;">
        <Flex align="center" gap="xxs" wrap={false} style="flex-grow: 1;">
            <TextInput style="flex-grow: 1;" icon={Search} bind:value={searchValue} placeholder="Rechercher" />
            {#if options.length > 0}
                <Select {options} bind:value={option} />
            {/if}
        </Flex>

        {#if maxPage > 1}
            <FileListNavigation bind:page {maxPage} />
        {/if}
    </Flex>

    <Stack gap="sm">
        {@render children?.()}
        {#each pageFiles as file, index (index)}
            <File url={getUrl(file)} fileItem={file} showCross={false}>
                {#snippet metadata()}
                    {#each metadatas as meta, index (index)}
                        <small class="text-muted">{meta(file)}</small>
                    {/each}
                {/snippet}
            </File>
        {/each}
    </Stack>
</Stack>
