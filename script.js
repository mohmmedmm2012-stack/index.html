document.addEventListener('DOMContentLoaded', () => {
    // الحصول على جميع الأزرار التي تفتح النوافذ
    const modalTriggers = document.querySelectorAll('.modal-trigger');
    const subActions = document.querySelectorAll('.brand-subaction');
    const searchInput = document.querySelector('#brand-search');
    const searchForm = document.querySelector('.search-box');
    const clearSearch = document.querySelector('.clear-search');
    const searchStatus = document.querySelector('.search-status');
    const searchResults = document.querySelector('.search-results');
    const searchModal = document.querySelector('#search-modal');
    const searchModalStatus = document.querySelector('.search-modal-status');
    const buttonsContainer = document.querySelector('.buttons-container');

    // الحصول على جميع أزرار الإغلاق
    const modalCloses = document.querySelectorAll('.modal-close');
    const viewHistory = [];
    let activeView = null;
    let viewDepth = 0;
    const historyStateKey = '__biotechBrandsViewDepth';
    const installButton = document.querySelector('#install-app-button');
    let deferredInstallPrompt = null;

    const currentHistoryState = () => (
        history.state && typeof history.state === 'object' ? history.state : {}
    );
    history.replaceState({ ...currentHistoryState(), [historyStateKey]: 0 }, '', location.href);

    const closeModal = modal => {
        modal.classList.remove('is-open');
        modal.setAttribute('aria-hidden', 'true');
        if (activeView === modal) {
            closeAllViews();
        }
    };

    const normalizeText = text => String(text)
        .normalize('NFKC')
        .replace(/[\u064B-\u065F\u0670]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/[ىة]/g, character => character === 'ى' ? 'ي' : 'ه')
        .trim()
        .toLocaleLowerCase('ar');

    const priceEntries = Array.from(document.querySelectorAll('.routine-image-caption')).map(caption => {
        const text = caption.textContent.trim();
        const price = text.match(/(?:price|السعر)\s*[:/ -]?\s*([\d,]+(?:\.\d{1,2})?)/i);
        return price ? {
            text: normalizeText(text.replace(price[0], '')).replace(/[^a-z0-9\u0600-\u06ff]/g, ''),
            price: price[1]
        } : null;
    }).filter(Boolean);

    const getProductSearchIndex = () => Array.from(document.querySelectorAll('#skin-data article')).flatMap(brand => {
        const products = [];

        Array.from(brand.querySelectorAll('button')).forEach(group => {
            const category = group.children[0] ? group.children[0].textContent.trim() : '';
            const detailsSource = group.children[1];
            if (!detailsSource) {
                return;
            }

            const headings = Array.from(detailsSource.querySelectorAll('h2'));
            headings.forEach((heading, index) => {
                const headingText = heading.cloneNode(true);
                headingText.querySelectorAll('br').forEach(element => {
                    element.replaceWith(document.createTextNode('\n'));
                });
                const titleLines = headingText.textContent.split(/\n+/).map(line => line.trim()).filter(Boolean);
                const titleLineSet = new Set(titleLines.map(normalizeText));
                const title = titleLines.join(' ');
                if (!title || /key\s+ingredients|active ingredients|skin care guide|advanced skin care/i.test(title)) {
                    return;
                }

                const range = document.createRange();
                range.setStartBefore(heading);
                if (headings[index + 1]) {
                    range.setEndBefore(headings[index + 1]);
                } else {
                    range.setEndAfter(detailsSource.lastChild);
                }

                const detail = document.createElement('div');
                detail.append(range.cloneContents());
                detail.querySelectorAll('br, hr').forEach(element => {
                    element.replaceWith(document.createTextNode('\n'));
                });
                const lines = detail.textContent.split(/\n+/).map(line => line.trim()).filter(Boolean);
                const detailText = lines.join(' ');
                if (!detailText) {
                    return;
                }

                const ingredientStart = lines.findIndex(line =>
                    /المواد\s*الفعاله|المكونات\s*الفعاله|active ingredients|key ingredients|ingredients/i.test(line)
                );
                const usageStart = lines.findIndex(line => /الاستخدام|طريقة الاستخدام|how to use|usage/i.test(line));
                const ingredients = ingredientStart < 0 ? '' : lines.slice(ingredientStart + 1, usageStart > ingredientStart ? usageStart : undefined)
                    .filter(line => !/^(المواد\s*الفعاله|المكونات\s*الفعاله|active ingredients|key ingredients|ingredients)\s*[:：]?$/i.test(line))
                    .join('، ');
                const benefitLines = lines.slice(0, ingredientStart < 0 ? (usageStart < 0 ? lines.length : usageStart) : ingredientStart)
                    .filter(line =>
                        !titleLineSet.has(normalizeText(line)) &&
                        !/المواد\s*الفعاله|المكونات\s*الفعاله|active ingredients|key ingredients|ingredients|الاستخدام|طريقة الاستخدام|how to use|usage/i.test(line) &&
                        !/لكل العملاء الذين يبحثون عن منتج/i.test(line) &&
                        !/^\d+(?:[.,]\d+)?$/.test(line)
                    );
                const benefits = benefitLines.slice(0, 3).join('، ');
                const priceMatch = detailText.match(/(?:price|السعر)\s*[:/ -]?\s*([\d,]+(?:\.\d{1,2})?)/i);
                const englishTitle = titleLines.filter(line => !/[\u0600-\u06ff]/.test(line)).join(' ');
                const titleKey = normalizeText(englishTitle).replace(/[^a-z0-9\u0600-\u06ff]/g, '');
                const listedPrice = priceEntries.find(entry => titleKey && entry.text.includes(titleKey));

                products.push({
                    title,
                    category,
                    ingredients,
                    benefits,
                    price: priceMatch ? priceMatch[1] : listedPrice ? listedPrice.price : '',
                    detailHTML: detail.innerHTML,
                    searchText: normalizeText(`${title} ${category} ${detailText}`)
                });
            });
        });

        return products;
    });

    const productSearchIndex = getProductSearchIndex();

    const getModalForTrigger = trigger => {
        const target = document.querySelector(trigger.dataset.modalTarget);
        if (target) {
            return target;
        }

        const brandCard = trigger.closest('.brand-card');
        const relatedAction = brandCard && brandCard.querySelector('.brand-subaction');
        return relatedAction ? document.querySelector(relatedAction.dataset.modalTarget) : null;
    };

    const showView = view => {
        if (!view || activeView === view) {
            return;
        }

        if (activeView) {
            viewHistory.push(activeView);
            activeView.classList.remove('is-open');
        }

        activeView = view;
        activeView.classList.add('is-open');
        activeView.setAttribute('aria-hidden', 'false');
        document.body.classList.toggle('modal-open', activeView.classList.contains('modal'));
        viewDepth += 1;
        history.pushState({ ...currentHistoryState(), [historyStateKey]: viewDepth }, '', location.href);
    };

    const restorePreviousView = () => {
        if (!activeView) {
            return;
        }

        activeView.classList.remove('is-open');
        activeView.setAttribute('aria-hidden', 'true');
        activeView = viewHistory.pop() || null;
        if (activeView) {
            activeView.classList.add('is-open');
            activeView.setAttribute('aria-hidden', 'false');
        }
        document.body.classList.toggle('modal-open', Boolean(activeView && activeView.classList.contains('modal')));
    };

    const goBack = () => {
        if (!activeView) {
            return;
        }
        if (viewDepth > 0) {
            history.back();
            return;
        }
        restorePreviousView();
    };

    const closeAllViews = () => {
        if (viewDepth > 0) {
            history.go(-viewDepth);
            return;
        }
        if (activeView) {
            activeView.classList.remove('is-open');
            activeView.setAttribute('aria-hidden', 'true');
        }
        activeView = null;
        viewHistory.length = 0;
        document.body.classList.remove('modal-open');
    };

    window.addEventListener('popstate', event => {
        const targetDepth = Number.isInteger(event.state && event.state[historyStateKey])
            ? event.state[historyStateKey]
            : 0;
        while (viewDepth > targetDepth) {
            restorePreviousView();
            viewDepth -= 1;
        }
        viewDepth = targetDepth;
    });

    const addBackButton = modal => {
        if (modal.classList.contains('search-modal')) {
            return;
        }
        const content = modal.querySelector('.modal-content');
        if (!content || content.querySelector('.modal-back')) {
            return;
        }

        const backButton = document.createElement('button');
        backButton.type = 'button';
        backButton.className = 'modal-back';
        backButton.textContent = 'رجوع / Back';
        backButton.setAttribute('aria-label', 'رجوع إلى الخطوة السابقة / Back to previous step');
        backButton.addEventListener('click', goBack);
        content.classList.add('has-modal-back');
        content.prepend(backButton);
    };

    document.querySelectorAll('.modal').forEach(addBackButton);

    const openModal = modal => {
        showView(modal);
    };

    const createProductDetail = product => {
        const modal = document.createElement('div');
        modal.className = 'modal product-detail-modal';
        modal.setAttribute('aria-hidden', 'true');

        const content = document.createElement('div');
        content.className = 'modal-content';
        content.setAttribute('role', 'dialog');
        content.setAttribute('aria-modal', 'true');
        content.setAttribute('aria-label', product.title);

        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.className = 'modal-close';
        closeButton.setAttribute('aria-label', 'إغلاق');
        closeButton.innerHTML = '&times;';

        const detail = document.createElement('div');
        detail.className = 'product-detail-body';
        detail.innerHTML = product.detailHTML;
        content.append(closeButton, detail);
        modal.append(content);
        document.body.append(modal);
        addBackButton(modal);
        closeButton.addEventListener('click', () => closeModal(modal));
        return modal;
    };

    const searchScreens = () => {
        const query = normalizeText(searchInput.value);
        searchResults.replaceChildren();

        clearSearch.hidden = query.length === 0;
        buttonsContainer.hidden = query.length > 0;

        if (!query) {
            searchStatus.textContent = `إجمالي المنتجات: ${productSearchIndex.length}`;
            if (activeView === searchModal) {
                closeModal(searchModal);
            }
            return;
        }

        const matches = productSearchIndex.filter(product => product.searchText.includes(query));
        matches.forEach(product => {
            const result = document.createElement('button');
            result.type = 'button';
            result.className = 'search-result';

            const title = document.createElement('span');
            title.className = 'search-result-title';
            title.textContent = product.title;
            result.append(title);

            const details = [
                product.category && `نوع البشرة/المشكلة: ${product.category}`,
                product.ingredients && `المواد الفعالة: ${product.ingredients}`,
                product.benefits && `الفائدة/الاستخدام: ${product.benefits}`,
                product.price && `السعر: ${product.price}`
            ].filter(Boolean);
            details.forEach(text => {
                const line = document.createElement('span');
                line.className = 'search-result-snippet';
                if (text.startsWith('المواد الفعالة: ')) {
                    const label = document.createElement('span');
                    label.className = 'ingredient-label';
                    label.textContent = 'المواد الفعالة';
                    line.append(label);

                    const badges = document.createElement('span');
                    badges.className = 'ingredient-badges';
                    text.slice('المواد الفعالة: '.length).split(/\s*(?:،|,|;|\+)\s*/).filter(Boolean).forEach(ingredient => {
                        const badge = document.createElement('span');
                        badge.className = 'ingredient-badge';
                        badge.textContent = ingredient;
                        badges.append(badge);
                    });
                    line.append(badges);
                } else {
                    line.textContent = text;
                }
                result.append(line);
            });

            result.addEventListener('click', () => openModal(createProductDetail(product)));
            searchResults.append(result);
        });

        searchStatus.textContent = `تم العثور على ${matches.length} منتجًا مطابقًا: ${searchInput.value.trim()}`;
        searchModalStatus.textContent = matches.length
            ? `عدد النتائج: ${matches.length}`
            : `لم يتم العثور على منتج أو مادة فعالة مطابقة لـ "${searchInput.value.trim()}".`;
        searchModal.classList.toggle('has-no-results', matches.length === 0);
        showView(searchModal);
    };

    searchForm.addEventListener('submit', event => {
        event.preventDefault();
        searchScreens();
    });
    clearSearch.addEventListener('click', () => {
        searchInput.value = '';
        searchScreens();
        searchInput.focus();
    });
    searchScreens();

    // إضافة حدث النقر لكل زر لفتح النافذة المناسبة
    modalTriggers.forEach(trigger => {
        trigger.addEventListener('click', () => {
            const brandCard = trigger.closest('.brand-card');
            const skinAction = brandCard && Array.from(brandCard.querySelectorAll('.brand-subaction')).find(action =>
                action.textContent.trim().toLowerCase() === 'skin'
            );

            if (skinAction && skinContentByBrand[skinAction.dataset.modalTarget]) {
                showBrandSkinMenu(skinAction.dataset.modalTarget, trigger.textContent.trim(), 'Products');
                return;
            }

            const modal = getModalForTrigger(trigger);
            openModal(modal);
        });
    });

    const skinContentByBrand = Object.fromEntries(
        Array.from(document.querySelectorAll('#skin-data article')).map(brand => [
            brand.dataset.modal,
            Array.from(brand.querySelectorAll('button')).map(button => ({
                title: button.children[0].innerHTML,
                text: button.children[1].innerHTML
            }))
        ])
    );
    const skinMenuModal = document.createElement('div');
    skinMenuModal.className = 'skin-menu-modal';
    skinMenuModal.innerHTML = `
        <div class="skin-menu-backdrop"></div>
        <div class="skin-menu-panel" role="dialog" aria-modal="true" aria-label="قائمة Skin">
            <div class="skin-menu-header">
                <h3 class="skin-menu-title">Skin</h3>
                <button type="button" class="skin-menu-back" aria-label="رجوع إلى الخطوة السابقة">رجوع</button>
                <button type="button" class="skin-menu-close" aria-label="إغلاق">&times;</button>
            </div>
            <div class="skin-menu-grid"></div>
        </div>
    `;
    document.body.appendChild(skinMenuModal);

    const closeSkinMenu = () => {
        skinMenuModal.classList.remove('is-open');
        if (activeView === skinMenuModal) {
            closeAllViews();
        }
        document.body.classList.toggle('modal-open', Boolean(activeView && activeView.classList.contains('modal')));
    };

    const showBrandSkinMenu = (modalId, brandName, menuType = 'Skin') => {
        const content = skinContentByBrand[modalId] || [];
        const modals = content.map(item => {
            const modal = document.createElement('div');
            modal.className = 'modal skin-choice-modal';
            if (modalId === '#modal36') {
                modal.classList.add('skin-guide-modal');
            }
            modal.innerHTML = `
                <div class="modal-content">
                    <span class="modal-close">&times;</span>
                    <h2>${item.title}</h2>
                    <p>${item.text}</p>
                </div>
            `;
            document.body.appendChild(modal);
            addBackButton(modal);
            modal.querySelector('.modal-close').addEventListener('click', () => closeModal(modal));
            return modal;
        });

        const grid = skinMenuModal.querySelector('.skin-menu-grid');
        grid.replaceChildren(...content.map((item, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'skin-choice';
            button.textContent = item.title;
            button.addEventListener('click', () => {
                openModal(modals[index]);
            });
            return button;
        }));

        skinMenuModal.querySelector('.skin-menu-title').textContent = `${brandName} - ${menuType}`;
        showView(skinMenuModal);
    };

    skinMenuModal.querySelector('.skin-menu-back').addEventListener('click', goBack);
    skinMenuModal.querySelector('.skin-menu-close').addEventListener('click', closeSkinMenu);
    skinMenuModal.querySelector('.skin-menu-backdrop').addEventListener('click', closeSkinMenu);

    subActions.forEach(action => {
        const actionText = action.textContent.trim().toLowerCase();
        action.dataset.kind = actionText === 'skin' ? 'skin' : 'hair';

        if (action.dataset.kind === 'skin') {
            action.addEventListener('click', () => {
                const modalId = action.getAttribute('data-modal-target');
                const brandName = action.closest('.brand-card').querySelector('.modal-trigger').textContent.trim();
                showBrandSkinMenu(modalId, brandName);
            });
            return;
        }

        action.addEventListener('click', () => {
            const modalId = action.getAttribute('data-modal-target');
            const modal = document.querySelector(modalId);
            openModal(modal);
        });
    });

    // إضافة حدث النقر لكل زر إغلاق
    modalCloses.forEach(closeBtn => {
        closeBtn.addEventListener('click', () => {
            closeModal(closeBtn.closest('.modal'));
        });
    });

    // إغلاق النافذة عند النقر خارجها
    window.addEventListener('click', (event) => {
        if (event.target.classList.contains('modal')) {
            closeModal(event.target);
        }
    });

    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            goBack();
        }
    });

    const isStandalone = window.matchMedia('(display-mode: standalone)').matches ||
        window.navigator.standalone === true;
    const isIOSSafari = /iPhone|iPad|iPod/.test(navigator.userAgent) &&
        /Safari/.test(navigator.userAgent) &&
        !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);

    if (!isStandalone && isIOSSafari) {
        installButton.hidden = false;
    }

    window.addEventListener('beforeinstallprompt', event => {
        event.preventDefault();
        deferredInstallPrompt = event;
        installButton.hidden = false;
    });

    installButton.addEventListener('click', async () => {
        if (isIOSSafari && !deferredInstallPrompt) {
            window.alert('لتثبيت التطبيق على iPhone أو iPad، اضغط زر المشاركة Share ثم اختر "إضافة إلى الشاشة الرئيسية" / To install, tap Share, then "Add to Home Screen".');
            return;
        }
        if (!deferredInstallPrompt) {
            return;
        }

        try {
            await deferredInstallPrompt.prompt();
            await deferredInstallPrompt.userChoice;
        } catch (error) {
            console.error('تعذر فتح نافذة تثبيت التطبيق:', error);
            window.alert('تعذر فتح نافذة التثبيت. حاول التثبيت من قائمة المتصفح.');
        } finally {
            deferredInstallPrompt = null;
            installButton.hidden = true;
        }
    });

    window.addEventListener('appinstalled', () => {
        deferredInstallPrompt = null;
        installButton.hidden = true;
    });

    if ('serviceWorker' in navigator && window.isSecureContext) {
        navigator.serviceWorker.register('./service-worker.js')
            .catch(error => console.error('تعذر تسجيل Service Worker:', error));
    }
});