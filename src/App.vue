<template>
  <router-view v-if="$route.meta.layout === 'fullscreen'" />
  <template v-else>
    <div class="container">
    <el-affix :offset="0">
      <el-header>
        <el-menu
          :default-active="activeIndex"
          class="el-menu-demo"
          mode="horizontal"
          active-text-color="var(--theme-primary)"
          menu-trigger="click"
        >
          <el-menu-item
            index="plate"
            style="color: var(--theme-secondary)"
            v-if="!mobileStatus"
            @click="mobileDrawerStatus = true"
          >
            <span>板块选择</span>
          </el-menu-item>
          <el-menu-item index="login" style="color: var(--theme-secondary)">
            <router-link to="/login">{{ cookieName }}</router-link>
          </el-menu-item>
          <div class="theme-toggle">
            <el-switch
              v-model="isDarkMode"
              inline-prompt
              :active-icon="Moon"
              :inactive-icon="Sunny"
              @change="handleThemeChange"
            />
          </div>
        </el-menu>
      </el-header>
    </el-affix>
    <el-container :class="bodyStyle">
      <el-aside width="200px" v-if="mobileStatus">
        <el-menu
          default-active="2"
          class="el-menu-vertical-demo"
          :collapse="false"
        >
          <banner-artwork :banner="sidebarBanner" />
          <router-link to="/home">
            <el-menu-item index="1" style="color: var(--theme-secondary)">
              <el-icon><house /></el-icon>
              <div>首页</div>
            </el-menu-item>
          </router-link>
          <router-link :to="'/plate/0/page/1'">
            <el-menu-item :index="'plate-' + 0" style="color: var(--theme-secondary)">
              <el-icon><guide /></el-icon>
              <div>时间线</div>
            </el-menu-item>
          </router-link>
          <el-sub-menu index="2">
            <template #title>
              <el-icon style="color: var(--theme-secondary)"><location /></el-icon>
              <span style="color: var(--theme-secondary)">板块</span>
            </template>
            <div v-for="(item, index) in plateList" :key="index">
              <router-link :to="'/plate/' + item.id + '/page/1'">
                <el-menu-item
                  :index="'plate-' + item.id"
                  style="color: var(--theme-secondary)"
                >
                  <el-icon><guide /></el-icon>
                  <div>{{ item.name }}</div>
                </el-menu-item>
              </router-link>
            </div>
          </el-sub-menu>
          <router-link to="/sageList">
            <el-menu-item index="sageList" style="color: var(--theme-secondary)">
              <el-icon><location /></el-icon>
              <div>sage串展示</div>
            </el-menu-item>
          </router-link>
          <router-link to="/bar">
            <el-menu-item index="bar" style="color: var(--theme-secondary)">
              <img class="song-entry-logo" src="@/assets/song-of-waves.svg" alt="" />
              <div>海浪之歌</div>
            </el-menu-item>
          </router-link>
          <a href="http://gitea.islander.top" target="_blank">
            <el-menu-item index="3" style="color: var(--theme-secondary)">
              <el-icon><location /></el-icon>
              <div>岛民hub</div>
            </el-menu-item>
          </a>
          <a href="https://github.com/A-islander/post-backup" target="_blank">
            <el-menu-item index="3" style="color: var(--theme-secondary)">
              <el-icon><location /></el-icon>
              <div>串备份地址</div>
            </el-menu-item>
          </a>
          <a
            href="https://docs.apipost.cn/preview/b58077f3ebc9caeb/6a197cc600cf6f5c"
            target="_blank"
          >
            <el-menu-item index="4" style="color: var(--theme-secondary)">
              <el-icon><location /></el-icon>
              <div>接口文档</div>
            </el-menu-item>
          </a>
          <a href="https://www.nmbxd.com" target="_blank">
            <el-menu-item index="8" style="color: var(--theme-secondary)">
              <el-icon><location /></el-icon>
              <div>x岛（三酱岛）</div>
            </el-menu-item>
          </a>
          <a href="https://www.naodong.fun" target="_blank">
            <el-menu-item index="5" style="color: var(--theme-secondary)">
              <el-icon><location /></el-icon>
              <div>脑洞</div>
            </el-menu-item>
          </a>
          <a href="http://bog.ac" target="_blank">
            <el-menu-item index="6" style="color: var(--theme-secondary)">
              <el-icon><location /></el-icon>
              <div>bog岛</div>
            </el-menu-item>
          </a>
          <a href="https://huanleegao.com/t" target="_blank">
            <el-menu-item index="7" style="color: var(--theme-secondary)">
              <el-icon><location /></el-icon>
              <div>欢乐恶狗岛</div>
            </el-menu-item>
          </a>
          <a href="https://mszym.top/" target="_blank">
            <el-menu-item index="7" style="color: var(--theme-secondary)">
              <el-icon><location /></el-icon>
              <div>钉幕石之音</div>
            </el-menu-item>
          </a>
        </el-menu>
      </el-aside>
      <el-main style="padding:0px">
        <router-view v-slot="{ Component }">
          <keep-alive include="plate,login">
            <component :is="Component" />
          </keep-alive>
        </router-view>
      </el-main>
    </el-container>
  </div>
  <el-drawer v-model="mobileDrawerStatus" size="50%" direction="ltr">
    <template #title>
      <span style="color: var(--theme-secondary)">板块选择</span>
    </template>
    <el-menu
      default-active="2"
      class="el-menu-mobile"
      :collapse="false"
      style="border-right: 0"
    >
      <banner-artwork :banner="sidebarBanner" />
      <router-link to="/home" @click="mobileDrawerStatus = false">
        <el-menu-item index="1" style="color: var(--theme-secondary)">
          <el-icon><house /></el-icon>
          <div>首页</div>
        </el-menu-item>
      </router-link>
      <router-link :to="'/plate/0/page/1'" @click="mobileDrawerStatus = false">
        <el-menu-item :index="'plate-' + 0" style="color: var(--theme-secondary)">
          <el-icon><guide /></el-icon>
          <div>时间线</div>
        </el-menu-item>
      </router-link>
      <el-sub-menu index="2">
        <template #title>
          <el-icon style="color: var(--theme-secondary)"><location /></el-icon>
          <span style="color: var(--theme-secondary)">板块</span>
        </template>
        <div v-for="(item, index) in plateList" :key="index">
          <router-link
            :to="'/plate/' + item.id + '/page/1'"
            @click="mobileDrawerStatus = false"
          >
            <el-menu-item :index="'plate-' + item.id" style="color: var(--theme-secondary)">
              <el-icon><guide /></el-icon>
              <div>{{ item.name }}</div>
            </el-menu-item>
          </router-link>
        </div>
      </el-sub-menu>
      <router-link to="/sageList" @click="mobileDrawerStatus = false">
        <el-menu-item index="sageList" style="color: var(--theme-secondary)">
          <el-icon><location /></el-icon>
          <div>sage串展示</div>
        </el-menu-item>
      </router-link>
      <router-link to="/bar" @click="mobileDrawerStatus = false">
        <el-menu-item index="bar" style="color: var(--theme-secondary)">
          <img class="song-entry-logo" src="@/assets/song-of-waves.svg" alt="" />
          <div>海浪之歌</div>
        </el-menu-item>
      </router-link>
      <a href="http://gitea.islander.top" target="_blank">
        <el-menu-item index="3" style="color: var(--theme-secondary)">
          <el-icon><location /></el-icon>
          <div>岛民hub</div>
        </el-menu-item>
      </a>
      <a href="https://github.com/A-islander/post-backup" target="_blank">
        <el-menu-item index="3" style="color: var(--theme-secondary)">
          <el-icon><location /></el-icon>
          <div>串备份地址</div>
        </el-menu-item>
      </a>
      <a
        href="https://docs.apipost.cn/preview/b58077f3ebc9caeb/6a197cc600cf6f5c"
        target="_blank"
      >
        <el-menu-item index="4" style="color: var(--theme-secondary)">
          <el-icon><location /></el-icon>
          <div>接口文档</div>
        </el-menu-item>
      </a>
      <a href="https://www.nmbxd.com" target="_blank">
        <el-menu-item index="8" style="color: var(--theme-secondary)">
          <el-icon><location /></el-icon>
          <div>x岛（三酱岛）</div>
        </el-menu-item>
      </a>
      <a href="https://www.naodong.fun" target="_blank">
        <el-menu-item index="5" style="color: var(--theme-secondary)">
          <el-icon><location /></el-icon>
          <div>脑洞</div>
        </el-menu-item>
      </a>
      <a href="http://bog.ac" target="_blank">
        <el-menu-item index="6" style="color: var(--theme-secondary)">
          <el-icon><location /></el-icon>
          <div>bog岛</div>
        </el-menu-item>
      </a>
      <a href="https://huanleegao.com/t" target="_blank">
        <el-menu-item index="7" style="color: var(--theme-secondary)">
          <el-icon><location /></el-icon>
          <div>欢乐恶狗岛</div>
        </el-menu-item>
      </a>
      <a href="https://mszym.top/" target="_blank">
        <el-menu-item index="7" style="color: var(--theme-secondary)">
          <el-icon><location /></el-icon>
          <div>钉幕石之音</div>
        </el-menu-item>
      </a>
    </el-menu>
    </el-drawer>
  </template>
</template>

<script lang="ts">
import axios from "axios";
import { provide, reactive, ref, toRefs, onMounted, onUnmounted } from "vue";
import store from "./store";
import { Moon, Sunny } from '@element-plus/icons-vue';
import BannerArtwork from "./components/BannerArtwork.vue";
import {
  FALLBACK_BANNER,
  fetchBannerManifest,
  selectDailySidebarBanner,
} from "./services/banner";
export default {
  components: { BannerArtwork },
  setup() {
    let bodyStyle = ref("");
    let mobileStatus = ref(false);
    let mobileDrawerStatus = ref(false);
    let isDarkMode = ref(false);
    const sidebarBanner = ref(FALLBACK_BANNER);

    let checkWidth = () => {
      let width = document.body.clientWidth;
      if (width > 1024) {
        mobileStatus.value = true;
        bodyStyle.value = "body-container";
      } else {
        mobileStatus.value = false;
        bodyStyle.value = "body-container-mobile";
      }
    };
    checkWidth();
    window.addEventListener("resize", checkWidth);
    let cookieName = ref(store.getters.getName);
    // 兜底判空：同时挡住空串、null，以及 localStorage 里可能被污染写入的
    // 字符串 "undefined" / "null"（脏值防御，避免左上角渲染出 "undefine" 之类）。
    if (
      cookieName.value == "" ||
      cookieName.value == null ||
      cookieName.value === "undefined" ||
      cookieName.value === "null"
    ) {
      cookieName.value = "获取饼干";
    }
    let updateCookieName = (name: string) => {
      cookieName.value = name;
    };
    provide("updateCookieName", updateCookieName);
    interface PlateItem {
      id: number;
      name: string;
    }

    let res = reactive({
      plateList: [] as PlateItem[],
    });
    let GetPlate = () => {
      axios.get("plate/get").then((response) => {
        res.plateList = response.data.data;
        store.commit("setPlate", res.plateList);
      });
    };
    GetPlate();
    const activeIndex = ref("1");

    const handleThemeChange = () => {
      const theme = isDarkMode.value ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', theme);
      localStorage.setItem('theme', theme);

      const themeLink = document.getElementById('theme-css') as HTMLLinkElement;
      if (themeLink) {
        themeLink.href = `/css/${theme}-theme.css`;
      }
    };

    onMounted(() => {
      const savedTheme = localStorage.getItem('theme') || 'light';
      isDarkMode.value = savedTheme === 'dark';
      handleThemeChange();
      fetchBannerManifest()
        .then((manifest) => {
          sidebarBanner.value = selectDailySidebarBanner(manifest);
        })
        .catch(() => {
          sidebarBanner.value = FALLBACK_BANNER;
        });
    });

    onUnmounted(() => {
      window.removeEventListener("resize", checkWidth);
    });

    return {
      ...toRefs(res),
      activeIndex,
      cookieName,
      mobileStatus,
      mobileDrawerStatus,
      bodyStyle,
      isDarkMode,
      Moon,
      Sunny,
      handleThemeChange,
      sidebarBanner,
    };
  },
};
</script>

<style>
.song-entry-logo { box-sizing: border-box; width: 26px; height: 26px; padding: 4px; margin-right: 7px; border-radius: 50%; background: #054749; }
html,
#app {
  width: 100%;
  height: 100%;
  margin: 0 auto;
}

body {
  margin: 0px;
}

.body-container {
  width: 80%;
  height: 100%;
  margin: 0 auto;
}

.body-container-mobile {
  width: 100%;
  height: 100%;
  font-size: 14px;
  margin: 0 auto;
}

.router-link-active {
  text-decoration: none;
  color: var(--text-primary);
}
a {
  text-decoration: none;
  color: var(--theme-secondary);
}
p {
  margin: 0 auto;
}

.el-menu {
  border-right: 0;
}

.theme-toggle {
  /* 用 margin-left:auto 推到水平菜单最右，让它正常参与 flex 布局占位，
     不再绝对定位遮挡左侧的「获取饼干」文字。 */
  margin-left: auto;
  display: flex;
  align-items: center;
  cursor: pointer;
}
</style>
