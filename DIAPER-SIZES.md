# Fraldas por tamanho

Na branch `feature/netlify-blobs-staging`, acesse a Base → Benchmark → **+ Meta de fraldas**. Crie uma meta para cada tamanho RN, P, M, G, XG ou XXG, informando a quantidade total em **unidades individuais**. O Dashboard mostra as metas de fraldas separadamente das fases de roupas.

Ao registrar uma compra, utilize **+ Registrar fraldas**. O formulário específico solicita **tamanho, marca, quantidade em fraldas individuais e comentários/detalhes** (por exemplo, tipo pants ou tradicional). Não informa número de pacotes. O campo de comentários é exibido nas informações do inventário, inclusive na consulta pública, então evite informações pessoais nesse campo. Metas de fraldas por tamanho usam categoria + tipo + tamanho e ignoram a fase; a opção `Tipo N2` soma marcas e descrições diferentes.

**Compatibilidade:** os registros e backups do esquema 3 existentes continuam válidos sem migração ou regravação automática. Fraldas antigas sem tamanho precisam receber um tamanho manualmente para serem somadas às novas metas. Metas genéricas antigas não são excluídas automaticamente: remova-as apenas quando não forem mais necessárias para evitar metas duplicadas.

A atualização de código não modifica o objeto `enxoval-private/current` do Netlify Blobs. A publicação de código novo aciona o deploy da branch; mantenha um backup JSON externo periódico.
